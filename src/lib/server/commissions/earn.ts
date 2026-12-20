/**
 * Commission earned, written when a sale or a return is posted — in the posting's own transaction,
 * so a sale that fails earns nothing. Imported by the posting service, which the seed scripts run
 * under plain Node: database and plain helpers only.
 *
 * A sale earns each of its people (the sales person, or the shares of a shared sale) what the
 * matching rule gives per line, at the rate of the sale's day. A return takes back the same share
 * of what each returned line earned, whatever the rate is now.
 */
import { and, eq, inArray, isNull, isNotNull, sql } from 'drizzle-orm';
import type { Tx } from '$lib/server/stock/ledger';
import {
	commissionEntry,
	commissionRule,
	item,
	organization,
	saleShare,
	salesPerson,
	stockDocument,
	stockDocumentLine,
	stockMovement
} from '$lib/server/db/schema';
import { unitFactors } from '$lib/server/units';
import { commissionOf, commissionSettings, ruleFor, takenBack, type Share } from '$lib/commissions';
import { cents, round4 } from '$lib/money';

type Reader = Pick<Tx, 'select'>;

/** The business's commission settings. */
export async function settingsOf(orgId: number, reader: Reader) {
	const [row] = await reader
		.select({ settings: organization.commissionSettings })
		.from(organization)
		.where(eq(organization.id, orgId));
	return commissionSettings(row?.settings);
}

/** The sales person whose login this is, when they are one and still active. */
export async function salesPersonOfUser(orgId: number, userId: string, reader: Reader) {
	const [row] = await reader
		.select({ id: salesPerson.id })
		.from(salesPerson)
		.where(
			and(
				eq(salesPerson.orgId, orgId),
				eq(salesPerson.userId, userId),
				eq(salesPerson.isActive, true),
				isNull(salesPerson.deletedAt)
			)
		);
	return row?.id ?? null;
}

/** Who shares a sale: its shares, or its one sales person with all of it. */
export async function sharesOf(
	documentId: number,
	salesPersonId: number | null,
	reader: Reader
): Promise<Share[]> {
	const rows = await reader
		.select({ salesPersonId: saleShare.salesPersonId, share: saleShare.share })
		.from(saleShare)
		.where(eq(saleShare.documentId, documentId));
	if (rows.length) return rows;
	return salesPersonId ? [{ salesPersonId, share: 100 }] : [];
}

/** A document's priced lines, with what each sold for before VAT, what it cost, and base units. */
async function pricedLines(documentId: number, tx: Tx) {
	const rows = await tx
		.select({
			id: stockDocumentLine.id,
			itemId: stockDocumentLine.itemId,
			categoryId: item.categoryId,
			baseUomId: item.baseUomId,
			uomId: stockDocumentLine.uomId,
			quantity: stockDocumentLine.quantity,
			returnOfLineId: stockDocumentLine.returnOfLineId,
			// Before VAT: priced lines only, so the sale price.
			sales: sql<number>`ROUND(${stockDocumentLine.quantity} * ${stockDocumentLine.unitPrice}, 2)`
		})
		.from(stockDocumentLine)
		.innerJoin(item, eq(item.id, stockDocumentLine.itemId))
		.where(
			and(
				eq(stockDocumentLine.documentId, documentId),
				isNull(stockDocumentLine.deletedAt),
				isNotNull(stockDocumentLine.unitPrice)
			)
		);
	const costs = await tx
		.select({
			lineId: stockMovement.documentLineId,
			cost: sql<number>`ABS(SUM(${stockMovement.quantity} * ${stockMovement.unitCost}))`
		})
		.from(stockMovement)
		.where(eq(stockMovement.documentId, documentId))
		.groupBy(stockMovement.documentLineId);
	const factor = await unitFactors(
		tx,
		rows.map((r) => r.itemId),
		{ withDeleted: true }
	);
	return rows.map((r) => ({
		...r,
		sales: cents(Number(r.sales)),
		cost: cents(Number(costs.find((c) => c.lineId === r.id)?.cost ?? 0)),
		base: round4(r.quantity * (factor({ id: r.itemId, baseUomId: r.baseUomId }, r.uomId) ?? 1))
	}));
}

/**
 * Writes what a just-posted sale or return earned. Does nothing for anything else, for a sale
 * nobody is credited with, or when it was already written. Returns how many entries it wrote.
 */
export async function earnCommission(
	tx: Tx,
	options: { orgId: number; documentId: number; userId?: string | null }
) {
	const { orgId, documentId } = options;
	const [doc] = await tx
		.select()
		.from(stockDocument)
		.where(and(eq(stockDocument.id, documentId), eq(stockDocument.orgId, orgId)));
	if (!doc || doc.status !== 'posted') return 0;
	if (doc.type !== 'issue' && doc.type !== 'sales_return') return 0;

	const [already] = await tx
		.select({ id: commissionEntry.id })
		.from(commissionEntry)
		.where(eq(commissionEntry.documentId, documentId))
		.limit(1);
	if (already) return 0;

	const lines = await pricedLines(documentId, tx);
	if (!lines.length) return 0;

	if (doc.type === 'sales_return') return takeBack(tx, orgId, doc, lines, options.userId);

	// Nobody picked: whoever recorded the sale, when the business says so and they sell for it.
	let personId = doc.salesPersonId;
	if (!personId && doc.createdBy) {
		const settings = await settingsOf(orgId, tx);
		if (settings.creditRecorder && settings.staff) {
			personId = await salesPersonOfUser(orgId, doc.createdBy, tx);
			if (personId) {
				await tx
					.update(stockDocument)
					.set({ salesPersonId: personId })
					.where(eq(stockDocument.id, doc.id));
			}
		}
	}
	const shares = await sharesOf(doc.id, personId, tx);
	if (!shares.length) return 0;

	const rules = (
		await tx
			.select()
			.from(commissionRule)
			.where(
				and(
					eq(commissionRule.orgId, orgId),
					eq(commissionRule.isActive, true),
					isNull(commissionRule.deletedAt)
				)
			)
	).map((r) => ({ ...r, rate: Number(r.rate) }));

	const values: (typeof commissionEntry.$inferInsert)[] = [];
	for (const s of shares) {
		for (const l of lines) {
			const rule = ruleFor(rules, {
				salesPersonId: s.salesPersonId,
				itemId: l.itemId,
				categoryId: l.categoryId,
				day: doc.docDate
			});
			if (!rule || rule.basis === 'none') continue;
			const amount = commissionOf(
				rule,
				{ sales: l.sales, cost: l.cost, quantity: l.base },
				s.share
			);
			values.push({
				orgId,
				salesPersonId: s.salesPersonId,
				kind: 'sale',
				documentId: doc.id,
				documentLineId: l.id,
				itemId: l.itemId,
				ruleId: rule.id,
				basis: rule.basis,
				rate: rule.rate,
				sales: cents((l.sales * s.share) / 100),
				cost: cents((l.cost * s.share) / 100),
				quantity: round4((l.base * s.share) / 100),
				amount,
				share: s.share,
				earnedOn: doc.docDate,
				createdBy: options.userId ?? doc.createdBy
			});
		}
	}
	if (values.length) await tx.insert(commissionEntry).values(values);
	return values.length;
}

async function takeBack(
	tx: Tx,
	orgId: number,
	doc: typeof stockDocument.$inferSelect,
	lines: Awaited<ReturnType<typeof pricedLines>>,
	userId?: string | null
) {
	const origIds = lines.map((l) => l.returnOfLineId).filter((id): id is number => id !== null);
	if (!origIds.length) return 0;
	const earned = await tx
		.select()
		.from(commissionEntry)
		.where(
			and(
				eq(commissionEntry.orgId, orgId),
				eq(commissionEntry.kind, 'sale'),
				inArray(commissionEntry.documentLineId, origIds)
			)
		);
	const values: (typeof commissionEntry.$inferInsert)[] = [];
	for (const l of lines) {
		for (const e of earned.filter((x) => x.documentLineId === l.returnOfLineId)) {
			const part = e.share / 100;
			// The person's part of the line sold, in base units, against their part returned.
			const sold = Number(e.quantity ?? 0);
			const returned = round4(l.base * part);
			values.push({
				orgId,
				salesPersonId: e.salesPersonId,
				kind: 'return',
				documentId: doc.id,
				documentLineId: l.id,
				itemId: l.itemId,
				ruleId: e.ruleId,
				basis: e.basis,
				rate: e.rate,
				sales: -cents(l.sales * part),
				cost: -cents(l.cost * part),
				quantity: -returned,
				amount: takenBack(e.amount, sold, returned),
				share: e.share,
				earnedOn: doc.docDate,
				createdBy: userId ?? doc.createdBy
			});
		}
	}
	if (values.length) await tx.insert(commissionEntry).values(values);
	return values.length;
}
