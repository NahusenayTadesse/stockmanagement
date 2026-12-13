/**
 * Stock added at a sale. The shelf and the system do not always agree: a delivery nobody entered,
 * a count that missed a box. A seller holding goods the system says are not there still sells
 * them — the sale must not wait — by saying so on the line. The missing quantity is then brought
 * in by an ordinary adjustment ("found") just before the sale posts, in the same transaction, so
 * stock never goes negative and the sale takes it out at a real cost.
 *
 * Each such adjustment names its sale and waits to be checked by someone who may post
 * adjustments, unless the seller is one of them.
 */
import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { db } from '$lib/server/db';
import {
	item,
	location,
	serialUnit,
	stockDocument,
	stockDocumentLine,
	stockMovement,
	uom,
	user
} from '$lib/server/db/schema';
import { postDocument, StockError, type Tx } from '$lib/server/stock/post';
import { availabilityAt } from '$lib/server/stock/availability';
import { factorIn, packsOf } from '$lib/server/units';
import { round4 } from '$lib/money';
import { m } from '$lib/paraglide/messages.js';

type Reader = Pick<typeof db, 'select'>;

/** A sale line, as far as missing stock goes. */
export type SaleLine = {
	itemId: number;
	uomId: number;
	quantity: number;
	serials?: string[];
	/** The seller has the goods though the system shows too few: add what is missing. */
	addMissing?: boolean;
	/** Items with expiry dates: the date on the goods found. */
	expiryDate?: string | null;
};

/**
 * Brings in what the flagged lines need beyond what is sellable here, and posts it. Returns the
 * adjustment, or null when nothing was missing after all (someone received it meanwhile).
 */
export async function addMissingStock(
	tx: Tx,
	input: {
		orgId: number;
		userId: string;
		saleId: number;
		branchId: number;
		locationId: number;
		today: string;
		lines: SaleLine[];
		/** The seller may post adjustments: nobody else needs to check this one. */
		checked: boolean;
	}
): Promise<number | null> {
	const flagged = input.lines.filter((l) => l.addMissing);
	if (!flagged.length) return null;
	const ids = [...new Set(flagged.map((l) => l.itemId))];
	// Locked before counting: two sales finding the same missing box must not both add it.
	const items = (
		await tx
			.select()
			.from(item)
			.where(and(eq(item.orgId, input.orgId), inArray(item.id, ids)))
			.for('update')
	).filter((i) => i.stockTracked && !i.isKit);
	if (!items.length) return null;

	const [packs, sellable] = await Promise.all([
		packsOf(tx, ids),
		availabilityAt(input.orgId, input.locationId, input.today, tx)
	]);
	const adds: {
		it: (typeof items)[number];
		quantity: number;
		serials: string[];
		expiryDate: string | null;
	}[] = [];

	for (const it of items) {
		const lines = input.lines.filter((l) => l.itemId === it.id);
		const expiryDate = flagged.find((l) => l.itemId === it.id && l.expiryDate)?.expiryDate ?? null;
		if (it.trackSerials) {
			// Numbers the system has never seen on this shelf: those are the ones found.
			const wanted = [...new Set(lines.flatMap((l) => l.serials ?? []))];
			if (!wanted.length) continue;
			const here = await tx
				.select({ number: serialUnit.serialNumber })
				.from(serialUnit)
				.where(
					and(
						eq(serialUnit.orgId, input.orgId),
						eq(serialUnit.itemId, it.id),
						eq(serialUnit.locationId, input.locationId),
						eq(serialUnit.status, 'in_stock'),
						inArray(serialUnit.serialNumber, wanted)
					)
				);
			const known = new Set(here.map((r) => r.number));
			const missing = wanted.filter((n) => !known.has(n));
			if (missing.length) {
				adds.push({ it, quantity: missing.length, serials: missing, expiryDate });
			}
			continue;
		}
		let needed = 0;
		for (const l of lines) {
			const factor = factorIn(packs, it, l.uomId);
			if (factor === undefined) throw new StockError(m.sales_err_not_in_unit({ name: it.name }));
			needed += l.quantity * factor;
		}
		const short = round4(needed - (sellable.get(it.id)?.sellable ?? 0));
		if (short > 0) adds.push({ it, quantity: short, serials: [], expiryDate });
	}
	if (!adds.length) return null;

	const [doc] = await tx
		.insert(stockDocument)
		.values({
			orgId: input.orgId,
			type: 'adjustment',
			branchId: input.branchId,
			docDate: input.today,
			fromLocationId: input.locationId,
			reason: 'found',
			forSaleId: input.saleId,
			note: m.stock_added_at_sale_note(),
			checkedAt: input.checked ? new Date() : null,
			checkedBy: input.checked ? input.userId : null,
			createdBy: input.userId
		})
		.$returningId();
	for (const a of adds) {
		const lotted = a.it.trackLots || a.it.trackExpiry;
		await tx.insert(stockDocumentLine).values({
			orgId: input.orgId,
			documentId: doc.id,
			itemId: a.it.id,
			uomId: a.it.baseUomId,
			quantity: a.quantity,
			// Its own lot, named after the sale: it joins no delivery anyone recorded.
			lotNumber: lotted ? `SALE-${input.saleId}` : null,
			expiryDate: lotted ? a.expiryDate : null,
			serials: a.serials.length ? a.serials.join('\n') : null
		});
	}
	// The seller's word is the check here: approval limits would hold up a sale already made.
	await postDocument(tx, {
		orgId: input.orgId,
		documentId: doc.id,
		userId: input.userId,
		today: input.today,
		approved: true
	});
	return doc.id;
}

const sale = alias(stockDocument, 'sale');
const seller = alias(user, 'seller');
const checker = alias(user, 'checker');

/** Every adjustment made at a sale, newest first, one row per item added. */
export async function addedAtSaleList(orgId: number, reader: Reader = db) {
	return reader
		.select({
			id: stockDocument.id,
			lineId: stockDocumentLine.id,
			number: stockDocument.number,
			docDate: stockDocument.docDate,
			branchId: stockDocument.branchId,
			location: location.name,
			saleId: stockDocument.forSaleId,
			saleNumber: sale.number,
			item: item.name,
			itemId: item.id,
			quantity: stockDocumentLine.quantity,
			unit: uom.symbol,
			serials: stockDocumentLine.serials,
			value: sql<number>`COALESCE((
				SELECT SUM(${stockMovement.quantity} * ${stockMovement.unitCost}) FROM ${stockMovement}
				WHERE ${stockMovement.documentLineId} = ${stockDocumentLine.id}
			), 0)`.mapWith(Number),
			soldBy: seller.name,
			soldById: stockDocument.createdBy,
			checkedAt: stockDocument.checkedAt,
			checkedBy: checker.name
		})
		.from(stockDocument)
		.innerJoin(stockDocumentLine, eq(stockDocumentLine.documentId, stockDocument.id))
		.innerJoin(item, eq(item.id, stockDocumentLine.itemId))
		.innerJoin(uom, eq(uom.id, stockDocumentLine.uomId))
		.leftJoin(location, eq(location.id, stockDocument.fromLocationId))
		.leftJoin(sale, eq(sale.id, stockDocument.forSaleId))
		.leftJoin(seller, eq(seller.id, stockDocument.createdBy))
		.leftJoin(checker, eq(checker.id, stockDocument.checkedBy))
		.where(
			and(
				eq(stockDocument.orgId, orgId),
				isNotNull(stockDocument.forSaleId),
				eq(stockDocument.status, 'posted')
			)
		)
		.orderBy(desc(stockDocument.id), stockDocumentLine.id)
		.limit(2000);
}

/**
 * Marks these as looked over. The seller does not check their own: that is the point. Returns how
 * many were marked.
 */
export async function markAddedAtSaleChecked(
	tx: Tx,
	input: { orgId: number; userId: string; ids: number[]; branches: number[] | null }
) {
	if (!input.ids.length || (input.branches && !input.branches.length)) return 0;
	const rows = await tx
		.select({ id: stockDocument.id, createdBy: stockDocument.createdBy })
		.from(stockDocument)
		.where(
			and(
				eq(stockDocument.orgId, input.orgId),
				inArray(stockDocument.id, input.ids),
				isNotNull(stockDocument.forSaleId),
				sql`${stockDocument.checkedAt} IS NULL`,
				input.branches ? inArray(stockDocument.branchId, input.branches) : undefined
			)
		);
	const mine = rows.filter((r) => r.createdBy === input.userId);
	if (mine.length && mine.length === rows.length) {
		throw new StockError(m.stock_added_at_sale_not_own());
	}
	const ids = rows.filter((r) => r.createdBy !== input.userId).map((r) => r.id);
	if (!ids.length) return 0;
	await tx
		.update(stockDocument)
		.set({ checkedAt: new Date(), checkedBy: input.userId })
		.where(and(eq(stockDocument.orgId, input.orgId), inArray(stockDocument.id, ids)));
	return ids.length;
}
