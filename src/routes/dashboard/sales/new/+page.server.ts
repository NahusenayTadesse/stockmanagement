import { createHash } from 'node:crypto';
import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { hasPermission, requirePermission } from '@nahu/admin-kit/server/permissions';
import { localToday } from '@nahu/admin-kit/time';
import { db } from '$lib/server/db';
import { customer, organization, paymentMethod, serialUnit } from '$lib/server/db/schema';
import { orgIdOf } from '$lib/server/tenant';
import { locationOptions } from '$lib/server/options';
import { branchScope, locationBranches, requireBranch } from '$lib/server/scope';
import { sellingCatalogue } from '$lib/server/catalogue';
import { priceTable } from '$lib/server/pricing';
import { checkoutOnce, type CheckoutResult } from '$lib/server/pos';
import { hasFeature } from '$lib/server/features';
import { afterSale } from '$lib/server/afterSale';
import { attempt, refusal } from '$lib/server/actions';
import { checkoutPayload } from '$lib/schemas/pos';
import { saleHasWarranty } from '$lib/server/warranty';
import { attachReceipts, postedReceipts } from '$lib/server/transactions';
import { m } from '$lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

/**
 * Recording a sale: what was sold, to whom, for how much and how it was paid — one form, posted
 * at once. The everyday way to sell for a business without the till, and for a sale made away
 * from it. It goes through the till's own checkout, so the prices, the credit limit, the tax and
 * the stock taken are the same either way; only there is no shift.
 */
export const load: PageServerLoad = async ({ locals, url }) => {
	const orgId = orgIdOf(locals);
	const locations = (await locationOptions(orgId, await branchScope(locals)))
		// Nothing is sold out of quarantine.
		.filter((l) => l.kind !== 'quarantine')
		.sort(
			// Sales floors first: that is where goods are usually sold from.
			(a, b) => Number(b.kind === 'sales') - Number(a.kind === 'sales')
		);
	const asked = Number(url.searchParams.get('from'));
	const from = locations.find((l) => l.value === asked) ?? locations[0];
	if (!from) return { from: null, locations, items: [] };

	const [items, [org], methods] = await Promise.all([
		sellingCatalogue(orgId, Number(from.value)),
		db
			.select({
				vatRegistered: organization.vatRegistered,
				vatRate: organization.vatRate,
				totRate: organization.totRate
			})
			.from(organization)
			.where(eq(organization.id, orgId)),
		db
			.select({ value: paymentMethod.id, name: paymentMethod.name, kind: paymentMethod.kind })
			.from(paymentMethod)
			.where(
				and(
					eq(paymentMethod.orgId, orgId),
					eq(paymentMethod.status, true),
					isNull(paymentMethod.deletedAt)
				)
			)
			.orderBy(asc(paymentMethod.id))
	]);

	const customers = hasFeature(locals, 'customers')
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
		: null;

	// List prices, and each customer price list's, by `itemId:uomId`: choosing a customer
	// reprices the lines at once.
	const ids = items.map((i) => i.id);
	const lists = hasFeature(locals, 'priceLists')
		? [...new Set((customers ?? []).map((c) => c.priceListId).filter((id) => id !== null))]
		: [];
	const priceTables: Record<string, Record<string, number | null>> = {
		list: Object.fromEntries(await priceTable(orgId, ids, null))
	};
	await Promise.all(
		lists.map(async (id) => {
			priceTables[id] = Object.fromEntries(await priceTable(orgId, ids, id));
		})
	);

	// The serial (IMEI) numbers in stock here, to pick from rather than type.
	const serialItems = items.filter((i) => i.trackSerials).map((i) => i.id);
	const serials: Record<number, string[]> = {};
	if (serialItems.length) {
		const rows = await db
			.select({ itemId: serialUnit.itemId, number: serialUnit.serialNumber })
			.from(serialUnit)
			.where(
				and(
					eq(serialUnit.orgId, orgId),
					inArray(serialUnit.itemId, serialItems),
					eq(serialUnit.locationId, Number(from.value)),
					eq(serialUnit.status, 'in_stock')
				)
			)
			.orderBy(asc(serialUnit.serialNumber));
		for (const r of rows) (serials[r.itemId] ??= []).push(r.number);
	}

	return {
		from: Number(from.value),
		serials,
		locations,
		items,
		priceTables,
		customers: customers?.map((c) => ({
			...c,
			priceListId: lists.includes(c.priceListId ?? -1) ? c.priceListId : null
		})),
		methods,
		tax: org,
		canAddCustomer: hasPermission(locals, 'customers.manage'),
		// Paid less than the total: the rest is owed, which only a named customer can owe.
		credit: hasFeature(locals, 'credit')
	};
};

export const actions: Actions = {
	record: async (event) => {
		requirePermission(event.locals, 'sales.record');
		const orgId = orgIdOf(event.locals);
		const userId = event.locals.user!.id;
		const data = await event.request.formData();
		let payload;
		try {
			payload = checkoutPayload.parse(JSON.parse(String(data.get('payload'))));
		} catch {
			return refusal(m.sales_err_sale_unreadable(), 400);
		}
		// The transfer's screenshot, if one was chosen: refused before anything is sold.
		const receipts = postedReceipts(data);
		if (typeof receipts === 'string') return refusal(receipts, 400);
		const locationId = Number(data.get('locationId'));
		const branches = await locationBranches(orgId, [locationId]);
		await requireBranch(event.locals, branches.get(locationId));
		const [org] = await db
			.select({ maxDiscountPercent: organization.maxDiscountPercent })
			.from(organization)
			.where(eq(organization.id, orgId));

		let sale!: CheckoutResult;
		const posted = await attempt(event, async () => {
			const answer = await db.transaction(async (tx) => {
				const done = await checkoutOnce(
					tx,
					{
						orgId,
						userId,
						locationId,
						customerId: hasFeature(event.locals, 'customers') ? payload.customerId : null,
						note: payload.note,
						lines: payload.lines,
						payments: payload.payments,
						today: localToday(),
						allowOverLimit: hasPermission(event.locals, 'customers.credit'),
						allowDiscount: hasPermission(event.locals, 'sales.discount'),
						maxDiscountPercent: org.maxDiscountPercent
					},
					payload.requestKey,
					createHash('sha256')
						.update(JSON.stringify({ ...payload, locationId }))
						.digest('hex')
				);
				// A replay was filed the first time.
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
			return m.sales_record_done({ number: sale.number ?? '' });
		});
		if (!('done' in posted)) return posted;
		const { notes, failed } = await afterSale(orgId, sale.documentId, { userId });
		const hasWarranty =
			hasFeature(event.locals, 'warranty') && (await saleHasWarranty(orgId, sale.documentId));
		return { sale: { ...sale, notes, notesFailed: failed, hasWarranty } };
	}
};
