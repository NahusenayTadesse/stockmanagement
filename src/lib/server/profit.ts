/**
 * Profit: what the business made over a period, worked out the way a shopkeeper would.
 *
 *     sales (before VAT, less returns)
 *   − what those goods cost (the cost the ledger took them out at: average or FIFO)
 *   = gross profit
 *   − stock lost (written off, short on a count, lost on the road; less stock found)
 *   − commission earned by sales people (less what returns took back)
 *   − expenses (rent, salaries, transport…)
 *   + other income
 *   = profit
 *
 * A sale is a posted issue with prices on it, as on the sales list; an internal issue is not.
 * VAT and TOT are left out: they are the tax office's money, collected on its behalf. Every query
 * is filtered by the business first; the branch filter narrows by the sale's branch, the stock's
 * location and the expense's branch.
 */
import { and, eq, gte, inArray, isNotNull, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { addLocalDays } from '@nahu/admin-kit/time';
import { db } from '$lib/server/db';
import { qualified } from '$lib/server/db/sql';
import {
	branch,
	category,
	commissionEntry,
	expenseCategory,
	salesPerson,
	item,
	location,
	stockDocument,
	stockDocumentLine,
	stockMovement,
	transactions,
	uom,
	user
} from '$lib/server/db/schema';
import { lineNetSql } from '$lib/server/tax';
import { categoryNameSql, expenseCostSql } from '$lib/server/expenses';
import { periodBuckets } from '$lib/server/reports';
import { daysBetween } from '$lib/server/days';
import { unitFactors } from '$lib/server/units';
import { cents, round4 } from '$lib/money';
import { getLocale } from '$lib/paraglide/runtime';
import { m } from '$lib/paraglide/messages.js';

/** Which money the report looks at. `branchIds` null: the whole business, expenses and all. */
/** The database, or a test's own transaction. */
type Reader = Pick<typeof db, 'select'>;

export type ProfitPlace = { from: string; to: string; branchIds: number[] | null };

/** The sale lines of the period, rolled up by day, branch, seller and item. */
async function saleRows(orgId: number, p: ProfitPlace, reader: Reader = db) {
	// What each line's goods cost: the ledger's own figure, kit components included.
	const lineCost = reader
		.select({
			lineId: stockMovement.documentLineId,
			cost: sql<number>`-SUM(${stockMovement.quantity} * ${stockMovement.unitCost})`.as('cost')
		})
		.from(stockMovement)
		.where(
			and(
				eq(stockMovement.orgId, orgId),
				inArray(stockMovement.kind, ['issue', 'sales_return']),
				gte(stockMovement.docDate, p.from),
				lte(stockMovement.docDate, p.to),
				isNotNull(stockMovement.documentLineId)
			)
		)
		.groupBy(stockMovement.documentLineId)
		.as('line_cost');

	// List price over sale price on the sale line a return gives back: the same in any unit.
	const returnedListRatio = sql`(SELECT o.list_price / NULLIF(o.unit_price, 0) FROM ${stockDocumentLine} o WHERE o.id = ${stockDocumentLine.returnOfLineId})`;
	const sign = sql`CASE WHEN ${stockDocument.type} = 'sales_return' THEN -1 ELSE 1 END`;
	const cost = sql`COALESCE(${lineCost.cost}, 0)`;
	const rows = await reader
		.select({
			docDate: stockDocument.docDate,
			branchId: stockDocument.branchId,
			branch: branch.name,
			// Who gets the credit: the sales person, else whoever recorded the sale.
			sellerId: sql<
				string | null
			>`COALESCE(CONCAT('p', ${stockDocument.salesPersonId}), CONCAT('u', ${stockDocument.createdBy}))`,
			seller: sql<string | null>`COALESCE(${salesPerson.name}, ${user.name})`,
			itemId: item.id,
			item: sql<string>`IF(${item.variantLabel} IS NULL, ${item.name}, CONCAT(${item.name}, ' — ', ${item.variantLabel}))`,
			itemAm: item.nameAm,
			sku: item.sku,
			baseUomId: item.baseUomId,
			unit: uom.symbol,
			category: category.name,
			uomId: stockDocumentLine.uomId,
			quantity: sql<number>`SUM(${sign} * ${stockDocumentLine.quantity})`,
			sales: sql<number>`SUM(${sign} * ${lineNetSql})`,
			// Before discounts: the list price where the line was discounted, else what it sold for.
			// A return carries no list price of its own: it gives back the sale line's discount.
			listed: sql<number>`SUM(${sign} * ROUND(${stockDocumentLine.quantity} * COALESCE(${stockDocumentLine.listPrice}, ${stockDocumentLine.unitPrice} * ${returnedListRatio}, ${stockDocumentLine.unitPrice}, 0), 2))`,
			cost: sql<number>`SUM(${cost})`,
			// Stock sold at no cost: its profit is overstated until the cost is put right.
			uncosted: sql<number>`SUM(CASE WHEN ${stockDocument.type} = 'issue' AND (${item.stockTracked} = 1 OR ${item.isKit} = 1) AND ${cost} <= 0 AND ${stockDocumentLine.unitPrice} > 0 THEN 1 ELSE 0 END)`
		})
		.from(stockDocumentLine)
		.innerJoin(stockDocument, eq(stockDocument.id, stockDocumentLine.documentId))
		.innerJoin(item, eq(item.id, stockDocumentLine.itemId))
		.innerJoin(uom, eq(uom.id, item.baseUomId))
		.innerJoin(branch, eq(branch.id, stockDocument.branchId))
		.leftJoin(category, eq(category.id, item.categoryId))
		.leftJoin(user, eq(user.id, stockDocument.createdBy))
		.leftJoin(salesPerson, eq(salesPerson.id, stockDocument.salesPersonId))
		.leftJoin(lineCost, eq(lineCost.lineId, stockDocumentLine.id))
		.where(
			and(
				eq(stockDocument.orgId, orgId),
				inArray(stockDocument.type, ['issue', 'sales_return']),
				eq(stockDocument.status, 'posted'),
				gte(stockDocument.docDate, p.from),
				lte(stockDocument.docDate, p.to),
				isNull(stockDocument.deletedAt),
				isNull(stockDocumentLine.deletedAt),
				p.branchIds ? inArray(stockDocument.branchId, p.branchIds) : undefined,
				// Priced: a sale, not stock handed to a department.
				sql`EXISTS (SELECT 1 FROM ${stockDocumentLine} pl WHERE pl.document_id = ${qualified(stockDocument, stockDocument.id)} AND pl.unit_price IS NOT NULL AND pl.deleted_at IS NULL)`
			)
		)
		.groupBy(
			stockDocument.docDate,
			stockDocument.branchId,
			branch.name,
			stockDocument.createdBy,
			user.name,
			stockDocument.salesPersonId,
			salesPerson.name,
			item.id,
			item.name,
			item.variantLabel,
			item.nameAm,
			item.sku,
			item.baseUomId,
			uom.symbol,
			category.name,
			stockDocumentLine.uomId
		);

	// Quantities in each item's base unit, whatever pack they were sold in.
	const factor = await unitFactors(
		reader,
		rows.map((r) => r.itemId),
		{ withDeleted: true }
	);
	const am = getLocale() === 'am';
	return rows.map((r) => ({
		...r,
		item: am && r.itemAm ? r.itemAm : r.item,
		quantity: round4(
			Number(r.quantity) * (factor({ id: r.itemId, baseUomId: r.baseUomId }, r.uomId) ?? 1)
		),
		sales: Number(r.sales),
		listed: Number(r.listed),
		cost: Number(r.cost),
		uncosted: Number(r.uncosted)
	}));
}

/**
 * Stock that left without being sold, per day: written off (damaged, expired, short on a count)
 * and lost on the road between branches, less stock found on a count. Opening stock is neither.
 */
async function lossRows(orgId: number, p: ProfitPlace, reader: Reader = db) {
	const rows = await reader
		.select({
			docDate: stockMovement.docDate,
			value: sql<number>`SUM(-${stockMovement.quantity} * ${stockMovement.unitCost})`
		})
		.from(stockMovement)
		.innerJoin(stockDocument, eq(stockDocument.id, stockMovement.documentId))
		.innerJoin(location, eq(location.id, stockMovement.locationId))
		.where(
			and(
				eq(stockMovement.orgId, orgId),
				gte(stockMovement.docDate, p.from),
				lte(stockMovement.docDate, p.to),
				p.branchIds ? inArray(location.branchId, p.branchIds) : undefined,
				or(
					eq(stockMovement.kind, 'transit_loss'),
					and(
						eq(stockMovement.kind, 'adjustment_out'),
						sql`COALESCE(${stockDocument.reason}, 'other') <> 'opening'`
					),
					and(
						eq(stockMovement.kind, 'adjustment_in'),
						inArray(stockDocument.reason, ['count', 'found'])
					)
				)
			)
		)
		.groupBy(stockMovement.docDate);
	return rows.map((r) => ({ docDate: r.docDate, value: Number(r.value) }));
}

/**
 * Expenses and other income, per day, category and branch. Voided transactions never count. An
 * expense of the whole business (no branch) is in the business's profit but no one branch's.
 */
async function moneyRows(orgId: number, p: ProfitPlace, reader: Reader = db) {
	const name = categoryNameSql();
	const rows = await reader
		.select({
			occurredOn: transactions.occurredOn,
			purpose: transactions.purpose,
			branchId: transactions.branchId,
			categoryId: transactions.expenseCategoryId,
			category: name,
			// An expense: what it cost. Other income: money in, less any of it handed back.
			amount: sql<number>`SUM(CASE WHEN ${transactions.purpose} = 'expense' THEN ${expenseCostSql} ELSE CASE WHEN ${transactions.direction} = 'in' THEN 1 ELSE -1 END * ${transactions.amount} END)`
		})
		.from(transactions)
		.leftJoin(expenseCategory, eq(expenseCategory.id, transactions.expenseCategoryId))
		.where(
			and(
				eq(transactions.orgId, orgId),
				inArray(transactions.purpose, ['expense', 'other_income']),
				ne(transactions.status, 'void'),
				isNull(transactions.deletedAt),
				gte(transactions.occurredOn, p.from),
				lte(transactions.occurredOn, p.to)
			)
		)
		.groupBy(
			transactions.occurredOn,
			transactions.purpose,
			transactions.branchId,
			transactions.expenseCategoryId,
			expenseCategory.name,
			expenseCategory.nameAm
		);

	const counted: typeof rows = [];
	let wholeBusiness = 0;
	for (const r of rows) {
		const row = { ...r, amount: Number(r.amount) };
		if (!p.branchIds) counted.push(row);
		else if (r.branchId === null) wholeBusiness += r.purpose === 'expense' ? row.amount : 0;
		else if (p.branchIds.includes(r.branchId)) counted.push(row);
	}
	return { rows: counted, wholeBusiness: cents(wholeBusiness) };
}

/**
 * Commission earned per day: on sales, less what returns took back, plus bonuses and corrections.
 * A bonus or a correction belongs to no sale, so it is in the business's profit but no branch's.
 */
async function commissionRows(orgId: number, p: ProfitPlace, reader: Reader = db) {
	const rows = await reader
		.select({
			earnedOn: commissionEntry.earnedOn,
			branchId: stockDocument.branchId,
			amount: sql<number>`SUM(${commissionEntry.amount})`
		})
		.from(commissionEntry)
		.leftJoin(stockDocument, eq(stockDocument.id, commissionEntry.documentId))
		.where(
			and(
				eq(commissionEntry.orgId, orgId),
				gte(commissionEntry.earnedOn, p.from),
				lte(commissionEntry.earnedOn, p.to)
			)
		)
		.groupBy(commissionEntry.earnedOn, stockDocument.branchId);
	return rows
		.filter((r) => !p.branchIds || (r.branchId !== null && p.branchIds.includes(r.branchId)))
		.map((r) => ({ docDate: r.earnedOn, value: Number(r.amount) }));
}

// ── Adding up ─────────────────────────────────────────────────────────────────────────────────

export type ProfitTotals = {
	/** Before VAT, less returns. */
	sales: number;
	/** Taken off list prices at the counter. */
	discounts: number;
	/** What the goods sold cost. */
	cost: number;
	gross: number;
	/** Gross profit as a share of sales, in percent; null with no sales. */
	grossMargin: number | null;
	/** Stock written off or lost, less stock found. */
	losses: number;
	/** Earned by sales people. */
	commission: number;
	expenses: number;
	otherIncome: number;
	net: number;
	netMargin: number | null;
};

const percentOf = (part: number, whole: number) =>
	whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;

function totalsOf(
	sales: SaleRow[],
	losses: Awaited<ReturnType<typeof lossRows>>,
	money: Awaited<ReturnType<typeof moneyRows>>['rows'],
	commissions: Awaited<ReturnType<typeof commissionRows>> = []
): ProfitTotals {
	const sum = <T>(rows: T[], value: (r: T) => number) =>
		cents(rows.reduce((s, r) => s + value(r), 0));
	const salesTotal = sum(sales, (r) => r.sales);
	const cost = sum(sales, (r) => r.cost);
	const gross = cents(salesTotal - cost);
	const lost = sum(losses, (r) => r.value);
	const expenses = sum(
		money.filter((r) => r.purpose === 'expense'),
		(r) => r.amount
	);
	const otherIncome = sum(
		money.filter((r) => r.purpose === 'other_income'),
		(r) => r.amount
	);
	const commission = sum(commissions, (r) => r.value);
	const net = cents(gross - lost - commission - expenses + otherIncome);
	return {
		sales: salesTotal,
		discounts: Math.max(0, cents(sum(sales, (r) => r.listed) - salesTotal)),
		cost,
		gross,
		grossMargin: percentOf(gross, salesTotal),
		losses: lost,
		commission,
		expenses,
		otherIncome,
		net,
		netMargin: percentOf(net, salesTotal)
	};
}

type SaleRow = Awaited<ReturnType<typeof saleRows>>[number];

/** Sale rows added up by `keyOf`: what was sold, what it cost and what it made, best first. */
function rollUp<K, S extends Record<string, unknown>>(
	rows: SaleRow[],
	keyOf: (r: SaleRow) => K,
	start: (r: SaleRow) => S
) {
	const groups = new Map<
		K,
		{ head: S; sales: number; cost: number; quantity: number; uncosted: number }
	>();
	for (const r of rows) {
		const key = keyOf(r);
		const g = groups.get(key) ?? { head: start(r), sales: 0, cost: 0, quantity: 0, uncosted: 0 };
		g.sales += r.sales;
		g.cost += r.cost;
		g.quantity += r.quantity;
		g.uncosted += r.uncosted;
		groups.set(key, g);
	}
	return [...groups.values()]
		.map((g) => {
			const sales = cents(g.sales);
			const cost = cents(g.cost);
			return {
				...g.head,
				sales,
				cost,
				quantity: round4(g.quantity),
				profit: cents(sales - cost),
				margin: percentOf(sales - cost, sales),
				uncosted: g.uncosted
			};
		})
		.sort((a, b) => b.profit - a.profit);
}

/** The period of the same length just before this one, to compare with. */
export function previousPeriod(from: string, to: string) {
	const days = daysBetween(from, to) + 1;
	return { from: addLocalDays(from, -days), to: addLocalDays(from, -1) };
}

/** The whole report: the figures, the previous period's, a chart, and every breakdown. */
export async function profitReport(orgId: number, p: ProfitPlace, reader: Reader = db) {
	const before = { ...p, ...previousPeriod(p.from, p.to) };
	const [sales, losses, money, commissions, prevSales, prevLosses, prevMoney, prevCommissions] =
		await Promise.all([
			saleRows(orgId, p, reader),
			lossRows(orgId, p, reader),
			moneyRows(orgId, p, reader),
			commissionRows(orgId, p, reader),
			saleRows(orgId, before, reader),
			lossRows(orgId, before, reader),
			moneyRows(orgId, before, reader),
			commissionRows(orgId, before, reader)
		]);

	const totals = totalsOf(sales, losses, money.rows, commissions);
	const previous = totalsOf(prevSales, prevLosses, prevMoney.rows, prevCommissions);

	// Over time: days for up to two months, Ethiopian months beyond.
	const buckets = periodBuckets(p.from, p.to);
	const at = new Map(buckets.keys.map((k, i) => [k, i]));
	const series = () => buckets.keys.map(() => 0);
	const daySales = series();
	const dayGross = series();
	const dayCosts = series();
	const indexOf = (day: string) => at.get(buckets.keyOf(day));
	for (const r of sales) {
		const i = indexOf(r.docDate);
		if (i === undefined) continue;
		daySales[i] += r.sales;
		dayGross[i] += r.sales - r.cost;
	}
	for (const r of [...losses, ...commissions]) {
		const i = indexOf(r.docDate);
		if (i !== undefined) dayCosts[i] += r.value;
	}
	for (const r of money.rows) {
		const i = indexOf(r.occurredOn);
		if (i !== undefined) dayCosts[i] += r.purpose === 'expense' ? r.amount : -r.amount;
	}
	const chart = {
		byDay: buckets.byDay,
		labels: buckets.labels,
		sales: daySales.map(cents),
		gross: dayGross.map(cents),
		costs: dayCosts.map(cents),
		net: dayGross.map((g, i) => cents(g - dayCosts[i]))
	};

	// The day by day (or month by month) statement: a closing for each.
	const periods = buckets.keys.map((key, i) => ({
		key,
		period: buckets.labels[i],
		sales: chart.sales[i],
		gross: chart.gross[i],
		costs: chart.costs[i],
		net: chart.net[i]
	}));

	const noName = m.profit_no_category();
	const byItem = rollUp(
		sales,
		(r) => r.itemId,
		(r) => ({
			itemId: r.itemId,
			item: r.item,
			sku: r.sku,
			unit: r.unit,
			category: r.category ?? noName
		})
	);
	const byCategory = rollUp(
		sales,
		(r) => r.category ?? '',
		(r) => ({ category: r.category ?? noName })
	);
	const bySeller = rollUp(
		sales,
		(r) => r.sellerId ?? '',
		(r) => ({ seller: r.seller ?? m.profit_unknown_seller() })
	);
	const byBranch = rollUp(
		sales,
		(r) => r.branchId,
		(r) => ({ branch: r.branch })
	);

	const expenseTotals = new Map<string, number>();
	for (const r of money.rows) {
		if (r.purpose !== 'expense') continue;
		const name = r.category ?? m.expenses_no_category();
		expenseTotals.set(name, (expenseTotals.get(name) ?? 0) + r.amount);
	}
	const expenses = [...expenseTotals]
		.map(([category, amount]) => ({
			category,
			amount: cents(amount),
			share: percentOf(amount, totals.expenses) ?? 0
		}))
		.sort((a, b) => b.amount - a.amount);

	return {
		totals,
		previous,
		previousRange: { from: before.from, to: before.to },
		chart,
		periods,
		byItem,
		byCategory,
		bySeller,
		byBranch,
		expenses,
		/** Items sold with no cost on the books: their profit is too high. */
		uncosted: byItem.filter((r) => r.uncosted > 0).map((r) => ({ itemId: r.itemId, item: r.item })),
		/** Items that sold for less than they cost. */
		belowCost: byItem.filter((r) => r.profit < 0 && r.sales > 0).length,
		/** Expenses of the whole business, left out of a branch's figures. */
		wholeBusinessExpenses: money.wholeBusiness
	};
}
