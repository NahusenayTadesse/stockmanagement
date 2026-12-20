import { createHash } from 'node:crypto';
import { requireBranch, locationBranches } from '$lib/server/scope';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { hasPermission, requirePermission } from '@nahu/admin-kit/server/permissions';
import { localToday } from '@nahu/admin-kit/time';
import { db } from '$lib/server/db';
import { customer, organization, paymentMethod, priceList } from '$lib/server/db/schema';
import { orgIdOf } from '$lib/server/tenant';
import { locationOptions } from '$lib/server/options';
import { branchScope } from '$lib/server/scope';
import { sellingCatalogue, serialsAt } from '$lib/server/catalogue';
import { sellsToCustomers } from '$lib/server/customers';
import { priceTable } from '$lib/server/pricing';
import {
	checkout,
	checkoutOnce,
	checkoutResult,
	closeShift,
	currentShift,
	heldCarts,
	holdCart,
	openShift,
	shiftSummary,
	takeCart
} from '$lib/server/pos';
import { hasFeature } from '$lib/server/features';
import { saleHasWarranty } from '$lib/server/warranty';
import { afterSale } from '$lib/server/afterSale';
import { attempt, refusal } from '$lib/server/actions';
import { saleScreenCredit } from '$lib/server/commissions';
import { checkoutPayload } from '$lib/schemas/pos';
import { attachReceipts, postedReceipts } from '$lib/server/transactions';
import { smsSettings } from '$lib/server/sms';
import { m } from '$lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	const orgId = orgIdOf(locals);
	const userId = locals.user!.id;
	// Without till shifts, the till still sells inside one — opened for the seller with no float
	// and never counted — so a sale is recorded the same way either way.
	const shifts = hasFeature(locals, 'shifts');
	let shift = await currentShift(orgId, userId);

	if (!shift) {
		const locations = (await locationOptions(orgId, await branchScope(locals)))
			// Nothing is sold out of quarantine.
			.filter((l) => l.kind !== 'quarantine')
			.sort(
				// Sales floors first: that is where a till usually sells from.
				(a, b) => Number(b.kind === 'sales') - Number(a.kind === 'sales')
			);
		// One place to sell from and nothing to count: nothing to ask either.
		if (!shifts && locations.length === 1) {
			await db
				.transaction((tx) =>
					openShift(tx, { orgId, userId, locationId: Number(locations[0].value), openingFloat: 0 })
				)
				// Opened by a request that came in at the same moment: that one is the till's.
				.catch(() => undefined);
			shift = await currentShift(orgId, userId);
		}
		if (!shift) return { shift: null, shifts, locations };
	}

	await requireBranch(locals, shift.branchId);
	const [items, [org], methods, lists, sells, held] = await Promise.all([
		sellingCatalogue(orgId, shift.locationId),
		db
			.select({
				vatRegistered: organization.vatRegistered,
				vatRate: organization.vatRate,
				totRate: organization.totRate,
				maxDiscountPercent: organization.maxDiscountPercent
			})
			.from(organization)
			.where(eq(organization.id, orgId)),
		db
			.select({ id: paymentMethod.id, name: paymentMethod.name, kind: paymentMethod.kind })
			.from(paymentMethod)
			.where(
				and(
					eq(paymentMethod.orgId, orgId),
					eq(paymentMethod.status, true),
					isNull(paymentMethod.deletedAt)
				)
			)
			.orderBy(asc(paymentMethod.id)),
		db
			.select({ id: priceList.id })
			.from(priceList)
			.where(
				and(eq(priceList.orgId, orgId), eq(priceList.isActive, true), isNull(priceList.deletedAt))
			),
		sellsToCustomers(orgId),
		heldCarts(orgId)
	]);

	const ids = items.map((i) => i.id);
	// List prices, and each price list's, by `itemId:uomId` — so choosing a customer reprices the
	// cart at once.
	const priceTables: Record<string, Record<string, number | null>> = {
		list: Object.fromEntries(await priceTable(orgId, ids, null))
	};
	await Promise.all(
		lists.map(async (l) => {
			priceTables[l.id] = Object.fromEntries(await priceTable(orgId, ids, l.id));
		})
	);

	const customers = sells
		? await db
				.select({
					value: customer.id,
					name: sql<string>`CONCAT(${customer.name}, IF(${customer.phone} IS NULL, '', CONCAT(' · ', ${customer.phone})))`,
					priceListId: customer.priceListId
				})
				.from(customer)
				.where(
					and(eq(customer.orgId, orgId), eq(customer.isActive, true), isNull(customer.deletedAt))
				)
				.orderBy(asc(customer.name))
				// Without price lists, everyone pays the list price.
				.then((rows) =>
					hasFeature(locals, 'priceLists') ? rows : rows.map((c) => ({ ...c, priceListId: null }))
				)
		: null;

	return {
		orgId,
		shift,
		shifts,
		items,
		priceTables,
		customers,
		methods,
		held,
		// The serial (IMEI) numbers in stock here: one typed that is not among them was found.
		serials: await serialsAt(
			orgId,
			shift.locationId,
			items.filter((i) => i.trackSerials).map((i) => i.id)
		),
		tax: {
			vatRegistered: org.vatRegistered,
			vatRate: org.vatRate,
			totRate: org.totRate
		},
		maxDiscountPercent: org.maxDiscountPercent,
		// Who sold it and the promo code: when the business uses sales people.
		seller: await saleScreenCredit(locals),
		canDiscount: hasPermission(locals, 'sales.discount'),
		canCredit: hasPermission(locals, 'customers.credit'),
		// Stock the seller adds at a sale needs nobody else to check it.
		stockChecked: hasPermission(locals, 'stock.post'),
		// The business sends texts: the till offers to text the receipt.
		smsReceipts: Boolean((await smsSettings(orgIdOf(locals)))?.enabled)
	};
};

export const actions: Actions = {
	status: async (event) => {
		requirePermission(event.locals, 'pos.use');
		const key = String((await event.request.formData()).get('requestKey') ?? '');
		const sale = await checkoutResult(orgIdOf(event.locals), event.locals.user!.id, key);
		return sale
			? { sale: { ...sale, notes: [m.sales_checkout_recovered()], notesFailed: false } }
			: { notFound: true };
	},
	openShift: async (event) => {
		requirePermission(event.locals, 'pos.use');
		const data = await event.request.formData();
		const branches = await locationBranches(orgIdOf(event.locals), [
			Number(data.get('locationId'))
		]);
		await requireBranch(event.locals, branches.get(Number(data.get('locationId'))));
		const opened = await attempt(
			event,
			async () => {
				await db.transaction((tx) =>
					openShift(tx, {
						orgId: orgIdOf(event.locals),
						userId: event.locals.user!.id,
						locationId: Number(data.get('locationId')),
						openingFloat: Number(data.get('openingFloat') || 0)
					})
				);
				return null;
			},
			{ status: 400 }
		);
		if (!('done' in opened)) return opened;
		return { opened: true };
	},

	/** Rings up the sale: priced, paid, posted — then the fiscal receipt and e-invoice, if set up. */
	checkout: async (event) => {
		requirePermission(event.locals, 'pos.use');
		const orgId = orgIdOf(event.locals);
		const userId = event.locals.user!.id;
		const data = await event.request.formData();
		let payload;
		try {
			payload = checkoutPayload.parse(JSON.parse(String(data.get('payload'))));
		} catch {
			return refusal(m.sales_err_sale_unreadable(), 400);
		}
		// Screenshots of transfers, by payment line: refused before anything is sold.
		const receipts = postedReceipts(data);
		if (typeof receipts === 'string') return refusal(receipts, 400);
		const shift = await currentShift(orgId, userId);
		if (!shift) return refusal(m.sales_err_open_shift_first(), 409);
		const [org] = await db
			.select({ maxDiscountPercent: organization.maxDiscountPercent })
			.from(organization)
			.where(eq(organization.id, orgId));

		await requireBranch(event.locals, shift.branchId);
		let sale!: Awaited<ReturnType<typeof checkout>>;
		let replayed = false;
		const posted = await attempt(event, async () => {
			const answer = await db.transaction(async (tx) => {
				const done = await checkoutOnce(
					tx,
					{
						orgId,
						userId,
						shiftId: shift.id,
						customerId: payload.customerId,
						note: payload.note,
						lines: payload.lines,
						payments: payload.payments,
						today: localToday(),
						allowOverLimit: hasPermission(event.locals, 'customers.credit'),
						allowDiscount: hasPermission(event.locals, 'sales.discount'),
						stockChecked: hasPermission(event.locals, 'stock.post'),
						maxDiscountPercent: org.maxDiscountPercent,
						salesPersonId: payload.salesPersonId,
						promoCode: payload.promoCode,
						shares: payload.shares
					},
					payload.requestKey,
					createHash('sha256').update(JSON.stringify(payload)).digest('hex')
				);
				if (!done.replayed) {
					await attachReceipts(tx, {
						orgId,
						userId,
						files: receipts,
						paymentIds: done.sale.paymentIds
					});
				}
				return done;
			});
			sale = answer.sale;
			replayed = answer.replayed;
			return null;
		});
		if (!('done' in posted)) return posted;
		const { notes, failed } = replayed
			? { notes: [m.sales_checkout_recovered()], failed: false }
			: await afterSale(orgId, sale.documentId, {
					smsTo: payload.smsTo,
					userId
				});
		const hasWarranty =
			hasFeature(event.locals, 'warranty') && (await saleHasWarranty(orgId, sale.documentId));
		return { sale: { ...sale, notes, notesFailed: failed, hasWarranty } };
	},

	/**
	 * Without till shifts: stops selling from this place, to choose another. The shift underneath
	 * closes as it stands — there is no drawer to count.
	 */
	leavePlace: async (event) => {
		requirePermission(event.locals, 'pos.use');
		if (hasFeature(event.locals, 'shifts')) return refusal(m.sales_err_open_shift_first(), 409);
		const orgId = orgIdOf(event.locals);
		const userId = event.locals.user!.id;
		const shift = await currentShift(orgId, userId);
		if (!shift) return { left: true };
		await db.transaction(async (tx) => {
			const summary = await shiftSummary(orgId, shift.id, tx);
			await closeShift(tx, { orgId, shiftId: shift.id, userId, countedCash: summary.expectedCash });
		});
		return { left: true };
	},

	/** Puts the cart aside, to be taken up again. */
	hold: async (event) => {
		requirePermission(event.locals, 'pos.use');
		const orgId = orgIdOf(event.locals);
		const data = await event.request.formData();
		let cart: unknown;
		try {
			cart = JSON.parse(String(data.get('cart')));
		} catch {
			return refusal(m.sales_err_cart_unreadable(), 400);
		}
		const shift = await currentShift(orgId, event.locals.user!.id);
		await holdCart(db, {
			orgId,
			userId: event.locals.user!.id,
			shiftId: shift?.id ?? null,
			label: String(data.get('label') ?? '').slice(0, 80) || null,
			customerId: Number(data.get('customerId')) || null,
			cart
		});
		return { held: true };
	},

	/** Takes a held cart back into the till. */
	take: async (event) => {
		requirePermission(event.locals, 'pos.use');
		const id = Number((await event.request.formData()).get('id'));
		const row = await db.transaction((tx) => takeCart(tx, orgIdOf(event.locals), id));
		if (!row) return refusal(m.sales_err_cart_gone(), 404);
		return { taken: row.cart };
	}
};
