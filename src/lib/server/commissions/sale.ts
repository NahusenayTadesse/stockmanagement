/**
 * Who a sale is credited to, and the promo code it used: checked as the sale is rung up. Imported
 * by the till's checkout, which the seed scripts run under plain Node: database and plain helpers
 * only, and refusals as `StockError`.
 */
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import type { Tx } from '$lib/server/stock/ledger';
import {
	promoCode,
	saleShare,
	salesPerson,
	stockDocument,
	stockDocumentLine
} from '$lib/server/db/schema';
import { lineNetSql } from '$lib/server/tax';
import { StockError } from '$lib/server/stock/errors';
import {
	checkShares,
	normalCode,
	promoProblem,
	type CommissionSettings,
	type PromoProblem,
	type Share
} from '$lib/commissions';
import { cents } from '$lib/money';
import { m } from '$lib/paraglide/messages.js';

type Reader = Pick<typeof db, 'select'>;

/** One sales person of this business, or null. */
export async function salesPersonRow(orgId: number, id: number, reader: Reader = db) {
	const [row] = await reader
		.select()
		.from(salesPerson)
		.where(
			and(eq(salesPerson.id, id), eq(salesPerson.orgId, orgId), isNull(salesPerson.deletedAt))
		);
	return row ?? null;
}

// ── Promo codes ───────────────────────────────────────────────────────────────────────────────

/** How many posted sales used each code, and what they came to before VAT. */
async function codeUses(orgId: number, ids: number[] | null, reader: Reader) {
	const rows = await reader
		.select({
			promoCodeId: stockDocument.promoCodeId,
			uses: sql<number>`COUNT(DISTINCT ${stockDocument.id})`,
			sales: sql<number>`SUM(${lineNetSql})`,
			lastUsed: sql<string | null>`MAX(${stockDocument.docDate})`
		})
		.from(stockDocument)
		.innerJoin(stockDocumentLine, eq(stockDocumentLine.documentId, stockDocument.id))
		.where(
			and(
				eq(stockDocument.orgId, orgId),
				eq(stockDocument.type, 'issue'),
				eq(stockDocument.status, 'posted'),
				isNotNull(stockDocument.promoCodeId),
				isNull(stockDocumentLine.deletedAt),
				ids ? inArray(stockDocument.promoCodeId, ids) : undefined
			)
		)
		.groupBy(stockDocument.promoCodeId);
	return new Map(
		rows.map((r) => [
			r.promoCodeId!,
			{ uses: Number(r.uses), sales: cents(Number(r.sales)), lastUsed: r.lastUsed }
		])
	);
}

/** Every code of the business, with whose it is and how often it was used. */
export async function promoCodes(orgId: number, reader: Reader = db) {
	const rows = await reader
		.select({
			id: promoCode.id,
			code: promoCode.code,
			salesPersonId: promoCode.salesPersonId,
			person: salesPerson.name,
			discountPercent: promoCode.discountPercent,
			validFrom: promoCode.validFrom,
			validTo: promoCode.validTo,
			maxUses: promoCode.maxUses,
			note: promoCode.note,
			isActive: promoCode.isActive
		})
		.from(promoCode)
		.leftJoin(salesPerson, eq(salesPerson.id, promoCode.salesPersonId))
		.where(and(eq(promoCode.orgId, orgId), isNull(promoCode.deletedAt)))
		.orderBy(desc(promoCode.isActive), asc(promoCode.code));
	const uses = await codeUses(orgId, null, reader);
	return rows.map((r) => ({
		...r,
		uses: uses.get(r.id)?.uses ?? 0,
		sales: uses.get(r.id)?.sales ?? 0,
		lastUsed: uses.get(r.id)?.lastUsed ?? null
	}));
}

/** The codes a sale screen may take today, to check as they are typed. */
export async function usableCodes(orgId: number, today: string, reader: Reader = db) {
	return (await promoCodes(orgId, reader))
		.filter((c) => promoProblem(c, today) === null)
		.map((c) => ({
			id: c.id,
			code: c.code,
			salesPersonId: c.salesPersonId,
			person: c.person,
			discountPercent: c.discountPercent
		}));
}

/** What a typed code is, and why it cannot be used today if it cannot. */
export async function findPromo(
	orgId: number,
	typed: string,
	today: string,
	reader: Reader = db
): Promise<
	| { problem: PromoProblem; code: null }
	| {
			problem: PromoProblem | null;
			code: Awaited<ReturnType<typeof promoCodes>>[number];
	  }
> {
	const code = normalCode(typed);
	const [row] = await reader
		.select({ id: promoCode.id })
		.from(promoCode)
		.where(and(eq(promoCode.orgId, orgId), eq(promoCode.code, code), isNull(promoCode.deletedAt)));
	if (!row) return { problem: 'unknown', code: null };
	const found = (await promoCodes(orgId, reader)).find((c) => c.id === row.id)!;
	return { problem: promoProblem(found, today), code: found };
}

/** A code's problem in words. */
export function promoProblemText(problem: PromoProblem, code: string) {
	switch (problem) {
		case 'off':
			return m.commission_code_off({ code });
		case 'early':
			return m.commission_code_early({ code });
		case 'expired':
			return m.commission_code_expired({ code });
		case 'used_up':
			return m.commission_code_used_up({ code });
		default:
			return m.commission_code_unknown({ code });
	}
}

/**
 * Who a sale is credited to and the code it used, checked: the person picked (or the code's
 * person), the code usable today, the shares adding up. Throws a refusal in words.
 */
export async function saleCredit(
	tx: Reader,
	orgId: number,
	input: {
		salesPersonId?: number | null;
		promoCode?: string | null;
		shares?: Share[] | null;
		today: string;
		settings: CommissionSettings;
	}
) {
	let salesPersonId = input.salesPersonId || null;
	let promoCodeId: number | null = null;
	let discountPercent: number | null = null;
	const typed = input.promoCode?.trim();
	if (typed && input.settings.promoCodes) {
		const found = await findPromo(orgId, typed, input.today, tx);
		if (found.problem || !found.code) {
			throw new StockError(promoProblemText(found.problem!, normalCode(typed)));
		}
		promoCodeId = found.code.id;
		discountPercent = found.code.discountPercent;
		// The code says who brought the customer, unless someone was picked by hand.
		salesPersonId ??= found.code.salesPersonId;
	}
	let shares: Share[] = [];
	if (input.settings.split && input.shares && input.shares.length > 1) {
		const checked = checkShares(input.shares);
		if (!checked) throw new StockError(m.commission_err_shares());
		shares = checked;
		salesPersonId = checked[0].salesPersonId;
	}
	for (const id of new Set([salesPersonId, ...shares.map((s) => s.salesPersonId)])) {
		if (!id) continue;
		const p = await salesPersonRow(orgId, id, tx);
		if (!p) throw new StockError(m.commission_err_no_person());
		if (!p.isActive) throw new StockError(m.commission_err_person_off());
	}
	return { salesPersonId, promoCodeId, discountPercent, shares };
}

/** Writes a shared sale's shares. A sale with one person has none. */
export async function saveShares(
	tx: Pick<Tx, 'delete' | 'insert'>,
	orgId: number,
	documentId: number,
	shares: Share[]
) {
	await tx.delete(saleShare).where(eq(saleShare.documentId, documentId));
	if (shares.length > 1) {
		await tx
			.insert(saleShare)
			.values(
				shares.map((s) => ({ orgId, documentId, salesPersonId: s.salesPersonId, share: s.share }))
			);
	}
}
