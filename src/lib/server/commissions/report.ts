/**
 * Who sold the most: sales over a period by the person credited — the sales person picked or
 * typed in by code, else whoever recorded the sale — with their profit, discounts, returns and
 * commission, over time, and by promo code. A shared sale counts each person's share.
 */
import { and, eq, gte, inArray, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import {
	commissionEntry,
	item,
	promoCode,
	saleShare,
	salesPerson,
	stockDocument,
	stockDocumentLine,
	stockMovement,
	user
} from '$lib/server/db/schema';
import { lineNetSql } from '$lib/server/tax';
import { periodBuckets } from '$lib/server/reports';
import { cents } from '$lib/money';
import { m } from '$lib/paraglide/messages.js';

type Reader = Pick<typeof db, 'select'>;

export type SellerFilter = {
	from: string;
	to: string;
	branchIds: number[] | null;
	/** `p12` a sales person, `u…` someone who recorded sales. */
	seller?: string | null;
	categoryId?: number | null;
	/** Staff, outsiders, or sales nobody was picked for. */
	kind?: 'staff' | 'outside' | 'none' | null;
	promoCodeId?: number | null;
};

export async function topSellers(orgId: number, f: SellerFilter, reader: Reader = db) {
	const person = sql<
		number | null
	>`COALESCE(${saleShare.salesPersonId}, ${stockDocument.salesPersonId})`;
	const share = sql`COALESCE(${saleShare.share}, 100) / 100`;
	const sign = sql`CASE WHEN ${stockDocument.type} = 'sales_return' THEN -1 ELSE 1 END`;
	const key = sql<string>`IF(${person} IS NULL, CONCAT('u', COALESCE(${stockDocument.createdBy}, '')), CONCAT('p', ${person}))`;
	const lineCost = reader
		.select({
			lineId: stockMovement.documentLineId,
			cost: sql<number>`ABS(SUM(${stockMovement.quantity} * ${stockMovement.unitCost}))`.as('cost')
		})
		.from(stockMovement)
		.where(
			and(
				eq(stockMovement.orgId, orgId),
				inArray(stockMovement.kind, ['issue', 'sales_return']),
				gte(stockMovement.docDate, f.from),
				lte(stockMovement.docDate, f.to),
				isNotNull(stockMovement.documentLineId)
			)
		)
		.groupBy(stockMovement.documentLineId)
		.as('line_cost');
	const returnedListRatio = sql`(SELECT o.list_price / NULLIF(o.unit_price, 0) FROM ${stockDocumentLine} o WHERE o.id = ${stockDocumentLine.returnOfLineId})`;

	const kindFilter =
		f.kind === 'none'
			? sql`${person} IS NULL`
			: f.kind === 'staff'
				? sql`${salesPerson.userId} IS NOT NULL`
				: f.kind === 'outside'
					? sql`${person} IS NOT NULL AND ${salesPerson.userId} IS NULL`
					: undefined;

	const rows = await reader
		.select({
			key,
			personId: person,
			personName: salesPerson.name,
			personUser: salesPerson.userId,
			recorder: user.name,
			docDate: stockDocument.docDate,
			type: stockDocument.type,
			documentId: stockDocument.id,
			promoCodeId: stockDocument.promoCodeId,
			sales: sql<number>`SUM(${sign} * ${lineNetSql} * ${share})`,
			listed: sql<number>`SUM(${sign} * ROUND(${stockDocumentLine.quantity} * COALESCE(${stockDocumentLine.listPrice}, ${stockDocumentLine.unitPrice} * ${returnedListRatio}, ${stockDocumentLine.unitPrice}, 0), 2) * ${share})`,
			cost: sql<number>`SUM(${sign} * COALESCE(${lineCost.cost}, 0) * ${share})`
		})
		.from(stockDocumentLine)
		.innerJoin(stockDocument, eq(stockDocument.id, stockDocumentLine.documentId))
		.innerJoin(item, eq(item.id, stockDocumentLine.itemId))
		.leftJoin(
			saleShare,
			eq(saleShare.documentId, sql`COALESCE(${stockDocument.returnOfId}, ${stockDocument.id})`)
		)
		.leftJoin(salesPerson, eq(salesPerson.id, person))
		.leftJoin(user, eq(user.id, stockDocument.createdBy))
		.leftJoin(lineCost, eq(lineCost.lineId, stockDocumentLine.id))
		.where(
			and(
				eq(stockDocument.orgId, orgId),
				inArray(stockDocument.type, ['issue', 'sales_return']),
				eq(stockDocument.status, 'posted'),
				isNull(stockDocument.deletedAt),
				isNull(stockDocumentLine.deletedAt),
				isNotNull(stockDocumentLine.unitPrice),
				gte(stockDocument.docDate, f.from),
				lte(stockDocument.docDate, f.to),
				f.branchIds ? inArray(stockDocument.branchId, f.branchIds) : undefined,
				f.categoryId ? eq(item.categoryId, f.categoryId) : undefined,
				f.promoCodeId ? eq(stockDocument.promoCodeId, f.promoCodeId) : undefined,
				f.seller ? sql`${key} = ${f.seller}` : undefined,
				kindFilter
			)
		)
		.groupBy(
			key,
			person,
			salesPerson.name,
			salesPerson.userId,
			user.name,
			stockDocument.docDate,
			stockDocument.type,
			stockDocument.id,
			stockDocument.promoCodeId
		);

	// Commission earned in the period, by person.
	const earned = await reader
		.select({
			salesPersonId: commissionEntry.salesPersonId,
			amount: sql<number>`SUM(${commissionEntry.amount})`
		})
		.from(commissionEntry)
		.where(
			and(
				eq(commissionEntry.orgId, orgId),
				gte(commissionEntry.earnedOn, f.from),
				lte(commissionEntry.earnedOn, f.to)
			)
		)
		.groupBy(commissionEntry.salesPersonId);

	type Seller = {
		key: string;
		personId: number | null;
		name: string;
		kind: 'staff' | 'outside' | 'none';
		sales: number;
		returned: number;
		listed: number;
		cost: number;
		count: number;
		returns: number;
		codeSales: number;
	};
	const sellers = new Map<string, Seller>();
	const codes = new Map<number, { uses: Set<number>; sales: number; listed: number }>();
	for (const r of rows) {
		const sales = Number(r.sales);
		const s = sellers.get(r.key) ?? {
			key: r.key,
			personId: r.personId === null ? null : Number(r.personId),
			name: r.personName ?? r.recorder ?? m.profit_unknown_seller(),
			kind: r.personId === null ? 'none' : r.personUser ? 'staff' : 'outside',
			sales: 0,
			returned: 0,
			listed: 0,
			cost: 0,
			count: 0,
			returns: 0,
			codeSales: 0
		};
		s.sales += sales;
		s.listed += Number(r.listed);
		s.cost += Number(r.cost);
		if (r.type === 'issue') s.count += 1;
		else {
			s.returns += 1;
			s.returned -= sales;
		}
		if (r.promoCodeId) {
			s.codeSales += sales;
			const c = codes.get(r.promoCodeId) ?? { uses: new Set(), sales: 0, listed: 0 };
			if (r.type === 'issue') c.uses.add(r.documentId);
			c.sales += sales;
			c.listed += Number(r.listed);
			codes.set(r.promoCodeId, c);
		}
		sellers.set(r.key, s);
	}

	const people = [...sellers.values()]
		.map((s) => {
			const sales = cents(s.sales);
			const gross = sales + cents(s.returned);
			const commission = s.personId
				? cents(Number(earned.find((e) => e.salesPersonId === s.personId)?.amount ?? 0))
				: 0;
			return {
				key: s.key,
				personId: s.personId,
				name: s.name,
				kind: s.kind,
				sales,
				count: s.count,
				average: s.count ? cents(gross / s.count) : 0,
				profit: cents(s.sales - s.cost),
				margin: sales > 0 ? Math.round(((s.sales - s.cost) / sales) * 1000) / 10 : null,
				discounts: Math.max(0, cents(s.listed - s.sales)),
				returned: cents(s.returned),
				returnRate: gross > 0 ? Math.round((s.returned / gross) * 1000) / 10 : 0,
				commission,
				codeSales: cents(s.codeSales)
			};
		})
		.sort((a, b) => b.sales - a.sales)
		.map((p, i) => ({ ...p, rank: i + 1 }));

	// Over time, for the top five.
	const buckets = periodBuckets(f.from, f.to);
	const at = new Map(buckets.keys.map((k, i) => [k, i]));
	const top = people.slice(0, 5);
	const series = top.map((p) => ({ label: p.name, data: buckets.keys.map(() => 0) }));
	for (const r of rows) {
		const i = top.findIndex((p) => p.key === r.key);
		const b = at.get(buckets.keyOf(r.docDate));
		if (i >= 0 && b !== undefined) series[i].data[b] += Number(r.sales);
	}

	const codeIds = [...codes.keys()];
	const codeRows = codeIds.length
		? await reader
				.select({
					id: promoCode.id,
					code: promoCode.code,
					discountPercent: promoCode.discountPercent,
					person: salesPerson.name
				})
				.from(promoCode)
				.leftJoin(salesPerson, eq(salesPerson.id, promoCode.salesPersonId))
				.where(inArray(promoCode.id, codeIds))
		: [];

	return {
		people,
		chart: {
			labels: buckets.labels,
			series: series.map((s) => ({ ...s, data: s.data.map(cents) }))
		},
		codes: codeRows
			.map((c) => {
				const u = codes.get(c.id)!;
				return {
					...c,
					person: c.person ?? m.commission_code_nobody(),
					uses: u.uses.size,
					sales: cents(u.sales),
					discounts: Math.max(0, cents(u.listed - u.sales))
				};
			})
			.sort((a, b) => b.sales - a.sales),
		totals: {
			sales: cents(people.reduce((s, p) => s + p.sales, 0)),
			count: people.reduce((s, p) => s + p.count, 0),
			commission: cents(people.reduce((s, p) => s + p.commission, 0)),
			credited: cents(people.filter((p) => p.personId).reduce((s, p) => s + p.sales, 0))
		}
	};
}

/** Everyone a sale could be credited to, for the report's filter. */
export async function sellerOptions(orgId: number, reader: Reader = db) {
	const [people, users] = await Promise.all([
		reader
			.select({ id: salesPerson.id, name: salesPerson.name })
			.from(salesPerson)
			.where(and(eq(salesPerson.orgId, orgId), isNull(salesPerson.deletedAt))),
		reader
			.select({ id: user.id, name: user.name })
			.from(user)
			.where(and(eq(user.orgId, orgId), isNull(user.deletedAt)))
	]);
	return [
		...people.map((p) => ({ value: `p${p.id}`, name: p.name })),
		...users.map((u) => ({ value: `u${u.id}`, name: m.commission_recorded_by({ name: u.name }) }))
	].sort((a, b) => a.name.localeCompare(b.name));
}
