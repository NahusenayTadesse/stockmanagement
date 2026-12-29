/**
 * The Quick store: a small shop's one-screen way to keep its stock and prices and to sell, from a
 * phone, with or without a connection. It has no tables of its own. A sale goes through the
 * till's own `checkout`, so tax, the money book, returns and every report see it like any other
 * sale; a count, or stock that came in, is an ordinary stock adjustment; an item is an ordinary
 * item. Turn the Quick store off, or grow into the full till, and nothing has to be moved.
 */
import { createHash } from 'node:crypto';
import { and, asc, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { hasPermission } from '@nahu/admin-kit/server/permissions';
import type { RequestEvent } from '@sveltejs/kit';
import { recordAudit } from '@nahu/admin-kit/server/audit';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { localToday } from '@nahu/admin-kit/time';
import { db } from '$lib/server/db';
import {
	barcode,
	item,
	organization,
	paymentMethod,
	stockDocument,
	stockDocumentLine,
	stockMovement,
	transactionAttachment,
	transactions,
	uom,
	location
} from '$lib/server/db/schema';
import { orgIdOf } from '$lib/server/tenant';
import { locationOptions } from '$lib/server/options';
import { branchScope, locationBranches, requireBranch } from '$lib/server/scope';
import { sellingCatalogue } from '$lib/server/catalogue';
import { priceTable } from '$lib/server/pricing';
import { lineNetSql } from '$lib/server/tax';
import { checkoutOnce } from '$lib/server/pos';
import { hasFeature } from '$lib/server/features';
import { availabilityAt } from '$lib/server/stock/availability';
import { nextItemCode } from '$lib/server/items';
import { postedReceipts, attachReceipts } from '$lib/server/transactions';
import { saveUploadedFile } from '@nahu/admin-kit/server/files';
import { removeStoredFile } from '$lib/server/files';
import { ITEM_IMAGE_TYPES, MAX_ITEM_IMAGE_BYTES } from '$lib/schemas/items';
import { postDocument, StockError, type Tx } from '$lib/server/stock/post';
import { mayRemoveSale, removedSale, removeSaleFor } from '$lib/server/saleRemoval';
import { cents } from '$lib/money';
import { bankOf, logoFor } from '$lib/banks';
import type { FeatureId } from '$lib/features';
import { m } from '$lib/paraglide/messages.js';
import { checkDiscount, type DiscountCheck, type QuickItem } from '$lib/quick';
import { formatETB } from '@nahu/admin-kit/global';
import type { QuickManageInput, QuickSaleInput } from '$lib/schemas/quick';

/** Where the shop sells from: never quarantine, sales floors first. */
export async function quickPlaces(locals: App.Locals) {
	const places = await locationOptions(orgIdOf(locals), await branchScope(locals));
	return places
		.filter((l) => l.kind !== 'quarantine')
		.sort((a, b) => Number(b.kind === 'sales') - Number(a.kind === 'sales'));
}

/** How many of the latest sales the screen keeps to show. */
const RECENT = 60;

export type QuickSaleRow = {
	id: number;
	number: string | null;
	at: string;
	items: string;
	paid: number;
	/** How it was paid: Cash, or the bank. */
	method: string | null;
	/** The bank's receipt kept with the sale, a stored file name. */
	receipt: string | null;
	/**
	 * What it made: sold for, less what the goods cost. Null when it cannot be said — a person who
	 * may not see profit, or an item sold with no buying price yet.
	 */
	profit: number | null;
};

/**
 * Everything the screen needs to open at one place, and to be kept on the phone for use with no
 * connection.
 */
export async function quickState(locals: App.Locals, placeId?: number | null) {
	const orgId = orgIdOf(locals);
	const places = await quickPlaces(locals);
	const place = places.find((p) => Number(p.value) === placeId) ?? places[0];
	const can = {
		sell: hasPermission(locals, 'sales.record'),
		stock: hasPermission(locals, 'stock.post'),
		items: hasPermission(locals, 'items.manage'),
		discount: hasPermission(locals, 'sales.discount'),
		profit: hasPermission(locals, 'profit.view'),
		// Taking a sale back moves stock and voids its payments: who may do both.
		remove: mayRemoveSale(locals),
		// Correcting a sale: its items, prices, payment and date.
		edit: hasPermission(locals, 'sales.edit')
	};
	const features = {
		wholesale: hasFeature(locals, 'wholesale'),
		barcodes: hasFeature(locals, 'barcodes')
	};
	// The accounts a transfer can go into: the business's own bank accounts and wallets that have a
	// number, nothing else. The seller reads one out to the buyer.
	const accounts = (
		await db
			.select({
				id: paymentMethod.id,
				name: paymentMethod.name,
				number: paymentMethod.accountNumber,
				holder: paymentMethod.accountHolder
			})
			.from(paymentMethod)
			.where(
				and(
					eq(paymentMethod.orgId, orgId),
					inArray(paymentMethod.kind, ['bank', 'mobile_money']),
					sql`COALESCE(${paymentMethod.accountNumber}, '') <> ''`,
					eq(paymentMethod.status, true),
					isNull(paymentMethod.deletedAt)
				)
			)
			.orderBy(asc(paymentMethod.sortOrder), asc(paymentMethod.name))
	).map((a) => ({
		value: `acct:${a.id}`,
		name: a.name,
		holder: a.holder ?? '',
		number: a.number ?? '',
		logo: logoFor(a.name)
	}));
	const [org] = await db
		.select({
			vatRegistered: organization.vatRegistered,
			vatRate: organization.vatRate,
			totRate: organization.totRate,
			minProfitPercent: organization.minProfitPercent
		})
		.from(organization)
		.where(eq(organization.id, orgId));
	const units = await db
		.select({ value: uom.id, name: uom.symbol })
		.from(uom)
		.where(and(eq(uom.orgId, orgId), isNull(uom.deletedAt)))
		.orderBy(asc(uom.name));
	const base = {
		asOf: new Date().toISOString(),
		places: places.map((p) => ({ value: Number(p.value), name: p.name })),
		can,
		features,
		accounts,
		tax: { vatRegistered: org.vatRegistered, vatRate: org.vatRate, totRate: org.totRate },
		minProfitPercent: org.minProfitPercent,
		units
	};
	if (!place) return { ...base, locationId: null, items: [], hidden: 0, sales: [] };

	const locationId = Number(place.value);
	const catalogue = await sellingCatalogue(orgId, locationId);
	const ids = catalogue.map((c) => c.id);
	const [flags, prices, sales] = await Promise.all([
		ids.length
			? db
					.select({
						id: item.id,
						wholesale: item.wholesalePrice,
						wholesaleMin: item.wholesaleMin,
						cost: item.avgCost,
						needsMore: sql<boolean>`(${item.trackSerials} OR ${item.trackLots} OR ${item.trackExpiry})`
					})
					.from(item)
					.where(inArray(item.id, ids))
			: [],
		priceTable(orgId, ids, null),
		recentSales(orgId, locationId, can.profit)
	]);

	const shown: QuickItem[] = [];
	let hidden = 0;
	for (const c of catalogue) {
		const f = flags.find((x) => x.id === c.id);
		// Serial, lot and expiry items need their number or date at every sale: the full till asks.
		if (!f || Boolean(f.needsMore)) {
			hidden++;
			continue;
		}
		shown.push({
			id: c.id,
			name: c.name,
			nameAm: c.nameAm,
			sku: c.sku,
			unit: c.unit,
			uomId: c.baseUomId,
			price: prices.get(`${c.id}:${c.baseUomId}`) ?? null,
			wholesale: features.wholesale ? (f.wholesale ?? null) : null,
			wholesaleMin: f.wholesaleMin ?? 1,
			// A buying price goes only to whoever may see profit.
			cost: can.profit && Number(f.cost) > 0 ? Number(f.cost) : null,
			image: c.image ?? null,
			// Kits have no count of their own on the shelf screen either: sold, never counted here.
			onHand: c.kind === 'stock' ? c.physical : null,
			barcodes: c.barcodes.map((b) => b.code),
			taxCode: c.taxCode,
			totRate: c.totRate
		});
	}
	return { ...base, locationId, items: shown, hidden, sales };
}
export type QuickState = Awaited<ReturnType<typeof quickState>>;

/**
 * What each sale made: what its lines sold for, before any tax (the tax office's money, not the
 * shop's), less what the goods cost when the ledger took them out. A sale with a stocked item that
 * has no cost is left out: it would read as all profit.
 */
async function saleWorth(orgId: number, documentIds: number[], reader: Pick<typeof db, 'select'>) {
	const [lines, costs] = await Promise.all([
		reader
			.select({
				id: stockDocumentLine.id,
				documentId: stockDocumentLine.documentId,
				net: lineNetSql.mapWith(Number),
				stocked: item.stockTracked
			})
			.from(stockDocumentLine)
			.innerJoin(stockDocument, eq(stockDocument.id, stockDocumentLine.documentId))
			.innerJoin(item, eq(item.id, stockDocumentLine.itemId))
			.where(
				and(
					eq(stockDocument.orgId, orgId),
					inArray(stockDocumentLine.documentId, documentIds),
					isNull(stockDocumentLine.deletedAt)
				)
			),
		reader
			.select({
				lineId: stockMovement.documentLineId,
				cost: sql<number>`-SUM(${stockMovement.quantity} * ${stockMovement.unitCost})`.mapWith(
					Number
				)
			})
			.from(stockMovement)
			.where(
				and(
					eq(stockMovement.orgId, orgId),
					inArray(stockMovement.documentId, documentIds),
					eq(stockMovement.kind, 'issue')
				)
			)
			.groupBy(stockMovement.documentLineId)
	]);
	const made = new Map<number, number | null>();
	for (const l of lines) {
		const cost = costs.find((c) => c.lineId === l.id)?.cost ?? 0;
		const sofar = made.get(l.documentId);
		if (sofar === null) continue;
		if (l.stocked && l.net > 0 && cost <= 0) made.set(l.documentId, null);
		else made.set(l.documentId, Math.round(((sofar ?? 0) + l.net - cost) * 100) / 100);
	}
	return made;
}

/** The latest sales made from this place, with what was paid. */
export async function recentSales(
	orgId: number,
	locationId: number,
	withProfit: boolean,
	reader: Pick<typeof db, 'select'> = db
): Promise<QuickSaleRow[]> {
	const docs = await reader
		.select({ id: stockDocument.id, number: stockDocument.number, at: stockDocument.createdAt })
		.from(stockDocument)
		.where(
			and(
				eq(stockDocument.orgId, orgId),
				eq(stockDocument.type, 'issue'),
				eq(stockDocument.status, 'posted'),
				eq(stockDocument.fromLocationId, locationId),
				sql`NOT ${removedSale(stockDocument.id)}`
			)
		)
		.orderBy(desc(stockDocument.id))
		.limit(RECENT);
	if (!docs.length) return [];
	const ids = docs.map((d) => d.id);
	const [lines, paid, how, worth] = await Promise.all([
		reader
			.select({
				documentId: stockDocumentLine.documentId,
				name: item.name,
				quantity: stockDocumentLine.quantity
			})
			.from(stockDocumentLine)
			.innerJoin(item, eq(item.id, stockDocumentLine.itemId))
			.where(inArray(stockDocumentLine.documentId, ids))
			.orderBy(asc(stockDocumentLine.id)),
		reader
			.select({
				documentId: transactions.documentId,
				amount: sql<number>`SUM(${transactions.amount})`.mapWith(Number)
			})
			.from(transactions)
			.where(
				and(
					inArray(transactions.documentId, ids),
					eq(transactions.direction, 'in'),
					ne(transactions.status, 'void'),
					isNull(transactions.deletedAt)
				)
			)
			.groupBy(transactions.documentId),
		reader
			.select({
				documentId: transactions.documentId,
				method: paymentMethod.name,
				receipt: transactionAttachment.fileName
			})
			.from(transactions)
			.innerJoin(paymentMethod, eq(paymentMethod.id, transactions.paymentMethodId))
			.leftJoin(
				transactionAttachment,
				and(
					eq(transactionAttachment.transactionId, transactions.id),
					isNull(transactionAttachment.deletedAt)
				)
			)
			.where(
				and(
					inArray(transactions.documentId, ids),
					eq(transactions.direction, 'in'),
					ne(transactions.status, 'void'),
					isNull(transactions.deletedAt)
				)
			)
			.orderBy(asc(transactions.id)),
		withProfit ? saleWorth(orgId, ids, reader) : Promise.resolve(null)
	]);
	return docs.map((d) => ({
		id: d.id,
		number: d.number,
		at: (d.at ?? new Date()).toISOString(),
		items: lines
			.filter((l) => l.documentId === d.id)
			.map((l) => `${l.name} × ${Math.round(Number(l.quantity) * 10000) / 10000}`)
			.join(', '),
		paid: paid.find((p) => p.documentId === d.id)?.amount ?? 0,
		method: how.find((h) => h.documentId === d.id)?.method ?? null,
		receipt: how.find((h) => h.documentId === d.id && h.receipt)?.receipt ?? null,
		profit: worth?.get(d.id) ?? null
	}));
}

/** The business's payment method for cash, or for a bank: made the first time it is used. */
async function methodFor(tx: Tx, orgId: number, pay: 'cash' | 'transfer', bank: string | null) {
	if (pay === 'cash') {
		const [cash] = await tx
			.select({ id: paymentMethod.id })
			.from(paymentMethod)
			.where(
				and(
					eq(paymentMethod.orgId, orgId),
					eq(paymentMethod.kind, 'cash'),
					eq(paymentMethod.status, true),
					isNull(paymentMethod.deletedAt)
				)
			)
			.orderBy(asc(paymentMethod.id))
			.limit(1);
		if (cash) return cash.id;
		const [made] = await tx
			.insert(paymentMethod)
			.values({ orgId, name: 'Cash', kind: 'cash' })
			.$returningId();
		return made.id;
	}
	// One of the business's own accounts, picked from its list.
	const acct = /^acct:(\d+)$/.exec(bank ?? '');
	if (acct) {
		const [own] = await tx
			.select({ id: paymentMethod.id })
			.from(paymentMethod)
			.where(
				and(
					eq(paymentMethod.id, Number(acct[1])),
					eq(paymentMethod.orgId, orgId),
					ne(paymentMethod.kind, 'cash'),
					eq(paymentMethod.status, true),
					isNull(paymentMethod.deletedAt)
				)
			);
		if (!own) throw new StockError(m.quick_err_account());
		return own.id;
	}
	const known = bankOf(bank);
	if (!known) throw new StockError(m.quick_err_bank());
	const [found] = await tx
		.select({ id: paymentMethod.id, status: paymentMethod.status })
		.from(paymentMethod)
		.where(
			and(
				eq(paymentMethod.orgId, orgId),
				eq(paymentMethod.name, known.name),
				isNull(paymentMethod.deletedAt)
			)
		);
	if (found) return found.id;
	const [made] = await tx
		.insert(paymentMethod)
		.values({ orgId, name: known.name, kind: known.kind })
		.$returningId();
	return made.id;
}

/** The day a sale made on a phone belongs to: its own, unless the phone's clock is off. */
function saleDay(soldAt: string, today: string) {
	const asked = new Date(soldAt);
	const earliest = new Date(`${today}T00:00:00Z`).getTime() - 35 * 86_400_000;
	if (Number.isNaN(asked.getTime())) return today;
	const day = asked.toISOString().slice(0, 10);
	// Not in the future, and not so old that the books of that month are surely closed.
	return day > today || asked.getTime() < earliest ? today : day;
}

/**
 * Who is doing it and what they may: the request's person, rights, features and audit trail,
 * gathered once so the work below can run in any transaction (and be tested without a request).
 */
export type QuickActor = {
	orgId: number;
	userId: string;
	can: (permission: string) => boolean;
	has: (feature: FeatureId) => boolean;
	audit: (tx: Tx, entry: Parameters<typeof recordAudit>[2]) => Promise<unknown>;
};

export const actorOf = (event: RequestEvent): QuickActor => ({
	orgId: orgIdOf(event.locals),
	userId: event.locals.user!.id,
	can: (permission) => hasPermission(event.locals, permission),
	has: (feature) => hasFeature(event.locals, feature),
	audit: (tx, entry) => recordAudit(tx, event, entry)
});

/**
 * Records a sale from the Quick store. The prices are the item's own: list, or wholesale from
 * its minimum; anything else is a discount only who may give one can. A sale already made on a
 * phone is never refused for want of stock — what is missing is brought in, to be checked later.
 */
export async function recordQuickSale(
	event: RequestEvent,
	input: QuickSaleInput,
	receipts: Map<number, File>
) {
	const actor = actorOf(event);
	const branches = await locationBranches(actor.orgId, [input.locationId]);
	await requireBranch(event.locals, branches.get(input.locationId));
	return db.transaction((tx) => sellQuick(tx, actor, input, receipts));
}

/** Why a discounted price was refused, with the buying price only for who may see profit. */
export function discountRefusal(
	check: Extract<DiscountCheck, { ok: false }>,
	item: string,
	unitPrice: number,
	org: { minProfitPercent: number | null },
	sees: boolean
) {
	const price = formatETB(unitPrice);
	const percent = org.minProfitPercent ?? 0;
	if (check.reason === 'below_cost') {
		return sees
			? m.quick_err_below_cost_at({
					item,
					price,
					cost: formatETB(check.cost),
					lowest: formatETB(check.lowest)
				})
			: m.quick_err_below_cost({ item, price });
	}
	return sees
		? m.quick_err_thin_at({ item, price, percent, lowest: formatETB(check.lowest) })
		: m.quick_err_thin({ item, price, percent });
}

export async function sellQuick(
	tx: Tx,
	actor: QuickActor,
	input: QuickSaleInput,
	receipts: Map<number, File> = new Map()
) {
	const { orgId, userId } = actor;
	const ids = [...new Set(input.lines.map((l) => l.itemId))];
	const items = await tx
		.select({
			id: item.id,
			name: item.name,
			uomId: item.baseUomId,
			wholesale: item.wholesalePrice,
			wholesaleMin: item.wholesaleMin,
			cost: item.avgCost,
			stocked: item.stockTracked
		})
		.from(item)
		.where(and(eq(item.orgId, orgId), inArray(item.id, ids), isNull(item.deletedAt)));
	const prices = await priceTable(orgId, ids, null, tx);
	const [org] = await tx
		.select({
			maxDiscountPercent: organization.maxDiscountPercent,
			minProfitPercent: organization.minProfitPercent
		})
		.from(organization)
		.where(eq(organization.id, orgId));
	// Who may see profit may be told what the item cost; the rest are told only that it is too low.
	const sees = actor.can('profit.view');
	const wholesaleOn = actor.has('wholesale');

	// A line priced as wholesale must meet the item's minimum and charge its wholesale price.
	let allowDiscount = actor.can('sales.discount');
	const lines = input.lines.map((l) => {
		const it = items.find((i) => i.id === l.itemId);
		if (!it) throw new StockError(m.quick_err_item_gone());
		if (l.tier === 'wholesale') {
			const ok =
				wholesaleOn &&
				it.wholesale !== null &&
				l.quantity >= (it.wholesaleMin ?? 1) &&
				cents(l.unitPrice) === cents(it.wholesale);
			if (!ok) throw new StockError(m.quick_err_wholesale({ item: it.name }));
			// The business's own wholesale price is no discount for the seller to be refused.
			if (cents(l.unitPrice) < cents(prices.get(`${it.id}:${it.uomId}`) ?? 0)) allowDiscount = true;
		} else {
			// A haggled price may not lose the shop money, or make less than it asks for.
			const check = checkDiscount(
				l.unitPrice,
				prices.get(`${it.id}:${it.uomId}`) ?? null,
				it.stocked && Number(it.cost) > 0 ? Number(it.cost) : null,
				org.minProfitPercent
			);
			if (!check.ok) throw new StockError(discountRefusal(check, it.name, l.unitPrice, org, sees));
		}
		return {
			itemId: it.id,
			uomId: it.uomId,
			quantity: l.quantity,
			unitPrice: l.unitPrice,
			// The sale already happened: what the shelf lacks on paper is brought in, then sold.
			addMissing: true
		};
	});
	// A retail line sold below list needs the right to discount: checkout enforces it.

	const methodId = await methodFor(tx, orgId, input.pay, input.bank ?? null);
	const done = await checkoutOnce(
		tx,
		{
			orgId,
			userId,
			locationId: input.locationId,
			customerId: null,
			lines,
			payments: [],
			payAllWith: { methodId },
			today: saleDay(input.soldAt, localToday()),
			allowOverLimit: false,
			allowDiscount,
			stockChecked: actor.can('stock.post'),
			maxDiscountPercent: org.maxDiscountPercent
		},
		input.requestKey,
		createHash('sha256').update(JSON.stringify(input)).digest('hex')
	);
	// A replay was filed the first time.
	if (!done.replayed) {
		await attachReceipts(tx, { orgId, userId, files: receipts, paymentIds: done.sale.paymentIds });
	}
	return { sale: done.sale, replayed: done.replayed };
}

export { postedReceipts };

/** A stock adjustment by one item's change, posted at once. */
async function adjust(
	tx: Tx,
	actor: QuickActor,
	input: {
		locationId: number;
		itemId: number;
		/** Signed, in the item's base unit. */
		delta: number;
		reason: 'count' | 'opening' | 'other';
		cost: number | null;
		note: string;
	}
) {
	const { orgId, userId } = actor;
	const [place] = await tx
		.select({ id: location.id, branchId: location.branchId })
		.from(location)
		.where(
			and(eq(location.id, input.locationId), eq(location.orgId, orgId), isNull(location.deletedAt))
		);
	if (!place) throw new StockError(m.quick_err_place());
	const [it] = await tx
		.select({ id: item.id, uomId: item.baseUomId, stockTracked: item.stockTracked })
		.from(item)
		.where(and(eq(item.id, input.itemId), eq(item.orgId, orgId), isNull(item.deletedAt)));
	if (!it) throw new StockError(m.quick_err_item_gone());
	if (!it.stockTracked) throw new StockError(m.quick_err_not_counted());
	const today = localToday();
	const [doc] = await tx
		.insert(stockDocument)
		.values({
			orgId,
			type: 'adjustment',
			branchId: place.branchId,
			docDate: today,
			fromLocationId: place.id,
			reason: input.reason,
			note: input.note,
			createdBy: userId
		})
		.$returningId();
	await tx.insert(stockDocumentLine).values({
		orgId,
		documentId: doc.id,
		itemId: it.id,
		uomId: it.uomId,
		quantity: input.delta,
		unitCost: input.delta > 0 ? input.cost : null
	});
	return postDocument(tx, { orgId, documentId: doc.id, userId, today });
}

/** The stock, price and item changes of the Quick store. */
export async function manageQuick(
	event: RequestEvent,
	input: QuickManageInput
): Promise<{ id?: number }> {
	return db.transaction((tx) => manageIn(tx, actorOf(event), input));
}

export async function manageIn(
	tx: Tx,
	actor: QuickActor,
	input: QuickManageInput
): Promise<{ id?: number }> {
	const { orgId } = actor;
	const need = (permission: string) => {
		if (!actor.can(permission)) throw new WriteRefused(null, m.quick_err_not_allowed());
	};

	if (input.kind === 'count') {
		need('stock.post');
		const here = await availabilityAt(orgId, input.locationId, localToday(), tx);
		const now = here.get(input.itemId)?.onHand ?? 0;
		const delta = Math.round((input.count - now) * 10000) / 10000;
		if (delta === 0) return {};
		await adjust(tx, actor, {
			locationId: input.locationId,
			itemId: input.itemId,
			delta,
			reason: 'count',
			cost: null,
			note: m.quick_note_count()
		});
		return {};
	}

	if (input.kind === 'add') {
		need('stock.post');
		await adjust(tx, actor, {
			locationId: input.locationId,
			itemId: input.itemId,
			delta: input.quantity,
			reason: 'other',
			cost: actor.can('profit.view') ? input.cost : null,
			note: m.quick_note_added()
		});
		return {};
	}

	const wholesaleOn = actor.has('wholesale');

	if (input.kind === 'price') {
		need('items.manage');
		const [was] = await tx
			.select({
				price: item.salePrice,
				wholesale: item.wholesalePrice,
				wholesaleMin: item.wholesaleMin,
				cost: item.avgCost,
				stocked: item.stockTracked
			})
			.from(item)
			.where(and(eq(item.id, input.itemId), eq(item.orgId, orgId), isNull(item.deletedAt)))
			.for('update');
		if (!was) throw new WriteRefused('itemId', m.quick_err_item_gone());
		// Without wholesale on, what the item has stays as it is.
		const after = {
			salePrice: input.price,
			wholesalePrice: wholesaleOn ? input.wholesale : was.wholesale,
			wholesaleMin: wholesaleOn ? (input.wholesale ? input.wholesaleMin : null) : was.wholesaleMin
		};
		// The buying price is what the shop's stock is valued at: it is the cost the next sale is
		// worked against. Changed only when it was typed and is not what it was.
		const costChange =
			actor.can('profit.view') && input.cost !== null && was.stocked && input.cost !== was.cost
				? { avgCost: input.cost }
				: {};
		await tx
			.update(item)
			.set({ ...after, ...costChange, updatedBy: actor.userId })
			.where(eq(item.id, input.itemId));
		await actor.audit(tx, {
			table: 'item',
			recordId: input.itemId,
			action: 'update',
			before: {
				...('avgCost' in costChange && { avgCost: was.cost }),
				salePrice: was.price,
				wholesalePrice: was.wholesale,
				wholesaleMin: was.wholesaleMin
			},
			after: { ...after, ...costChange }
		});
		return {};
	}

	// A new item: a name, a price and how many there are.
	need('items.manage');
	let uomId = input.uomId;
	if (uomId) {
		const [ok] = await tx
			.select({ id: uom.id })
			.from(uom)
			.where(and(eq(uom.id, uomId), eq(uom.orgId, orgId), isNull(uom.deletedAt)));
		if (!ok) throw new WriteRefused('uomId', m.quick_err_unit());
	} else {
		const [first] = await tx
			.select({ id: uom.id })
			.from(uom)
			.where(and(eq(uom.orgId, orgId), isNull(uom.deletedAt)))
			// Pieces if the business has them: most things are counted in them.
			.orderBy(sql`${uom.symbol} = 'pcs' DESC`, asc(uom.id))
			.limit(1);
		uomId =
			first?.id ??
			(await tx.insert(uom).values({ orgId, name: 'Piece', symbol: 'pcs' }).$returningId())[0].id;
	}
	const code = input.barcode.trim();
	if (code) {
		if (!actor.has('barcodes')) throw new WriteRefused('barcode', m.quick_err_unit());
		const [dup] = await tx
			.select({ id: barcode.id })
			.from(barcode)
			.where(and(eq(barcode.orgId, orgId), eq(barcode.code, code), isNull(barcode.deletedAt)));
		if (dup) throw new WriteRefused('barcode', m.stock_err_barcode_taken());
	}
	const sku = input.code.trim();
	if (sku) {
		const [taken] = await tx
			.select({ id: item.id })
			.from(item)
			.where(and(eq(item.orgId, orgId), eq(item.sku, sku)));
		if (taken) throw new WriteRefused('code', m.quick_err_code_taken());
	}
	const [made] = await tx
		.insert(item)
		.values({
			orgId,
			sku: sku || (await nextItemCode(orgId, tx)),
			name: input.name,
			baseUomId: uomId,
			salePrice: input.price,
			wholesalePrice: wholesaleOn ? input.wholesale : null,
			wholesaleMin: wholesaleOn && input.wholesale ? input.wholesaleMin : null,
			createdBy: actor.userId
		})
		.$returningId();
	if (code) await tx.insert(barcode).values({ orgId, itemId: made.id, code });
	await actor.audit(tx, { table: 'item', recordId: made.id, action: 'create' });
	if (input.count > 0) {
		need('stock.post');
		await adjust(tx, actor, {
			locationId: input.locationId,
			itemId: made.id,
			delta: input.count,
			reason: 'opening',
			cost: input.cost,
			note: m.quick_note_opening()
		});
	}
	return { id: made.id };
}

/**
 * Puts a photo on an item, or replaces its photo (the old file goes from the disk: nothing else
 * points at it). The phone has already shrunk it; this only checks what the item form checks.
 * Returns the stored name.
 */
export async function setItemPhoto(event: RequestEvent, itemId: number, file: File) {
	const actor = actorOf(event);
	if (!actor.can('items.manage')) throw new WriteRefused(null, m.quick_err_not_allowed());
	if (!ITEM_IMAGE_TYPES.includes(file.type) || file.size > MAX_ITEM_IMAGE_BYTES) {
		throw new WriteRefused('file', m.quick_photo_bad());
	}
	const [was] = await db
		.select({ image: item.image })
		.from(item)
		.where(and(eq(item.id, itemId), eq(item.orgId, actor.orgId), isNull(item.deletedAt)));
	if (!was) throw new WriteRefused('itemId', m.quick_err_item_gone());

	const name = await saveUploadedFile(file);
	try {
		await db.transaction(async (tx) => {
			await tx
				.update(item)
				.set({ image: name, updatedBy: actor.userId })
				.where(and(eq(item.id, itemId), eq(item.orgId, actor.orgId)));
			await actor.audit(tx, {
				table: 'item',
				recordId: itemId,
				action: 'update',
				before: { image: was.image },
				after: { image: name }
			});
		});
	} catch (err) {
		removeStoredFile(name);
		throw err;
	}
	removeStoredFile(was.image);
	return name;
}

/** Takes back a sale made by mistake: stock back, its payments voided, the sale kept as removed. */
export const removeQuickSale = removeSaleFor;
