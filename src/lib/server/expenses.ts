/**
 * Expenses: rent, salaries, transport — the money it costs to keep the business open, which comes
 * off the profit. An expense is a transaction (money out, purpose `expense`) with a category, so
 * it is also in the money book, and voided rather than deleted like every other transaction.
 */
import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { addLocalDays } from '@nahu/admin-kit/time';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { db } from '$lib/server/db';
import { qualified } from '$lib/server/db/sql';
import {
	branch,
	expenseCategory,
	paymentMethod,
	transactionAttachment,
	transactions,
	user
} from '$lib/server/db/schema';
import { checkTransaction, orgTransaction } from '$lib/server/transactions';
import { assertOpen } from '$lib/server/books';
import { voidBlocker } from '$lib/server/voidRules';
import { ethiopianDay } from '$lib/format';
import { alias } from 'drizzle-orm/mysql-core';
import type { Scope } from '$lib/server/scope';
import { cents } from '$lib/money';
import { daysBetween } from '$lib/server/days';
import { getLocale } from '$lib/paraglide/runtime';
import { m } from '$lib/paraglide/messages.js';

type Reader = Pick<typeof db, 'select'>;

/** A category's name in the viewer's language: the Amharic one when there is one. */
export function categoryNameSql() {
	return getLocale() === 'am'
		? sql<string>`COALESCE(NULLIF(${expenseCategory.nameAm}, ''), ${expenseCategory.name})`
		: sql<string>`${expenseCategory.name}`;
}

/** The categories to file an expense under: the business's active ones, in its language. */
export async function expenseCategoryOptions(orgId: number) {
	const name = categoryNameSql();
	return db
		.select({ value: expenseCategory.id, name })
		.from(expenseCategory)
		.where(
			and(
				eq(expenseCategory.orgId, orgId),
				eq(expenseCategory.status, true),
				isNull(expenseCategory.deletedAt)
			)
		)
		.orderBy(asc(name));
}

/**
 * What an expense transaction costs the business: the amount paid plus any tax withheld from it
 * (paid to the tax office instead), and negative for money given back (a refunded deposit).
 */
export const expenseCostSql = sql<number>`CASE WHEN ${transactions.direction} = 'out' THEN 1 ELSE -1 END * (${transactions.amount} + ${transactions.withheld})`;

// ── The list ──────────────────────────────────────────────────────────────────────────────────

export type ExpenseFilters = {
	from: string;
	to: string;
	categoryId: number;
	methodId: number;
	branchId: number;
	q: string;
};

const isDay = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Filters from the query string. Defaults to the last 30 days. */
export function parseExpenseFilters(url: URL, today: string): ExpenseFilters {
	const p = url.searchParams;
	let from = isDay(p.get('from')) ? p.get('from')! : addLocalDays(today, -29);
	let to = isDay(p.get('to')) ? p.get('to')! : today;
	if (from > to) [from, to] = [to, from];
	return {
		from,
		to,
		categoryId: Number(p.get('category')) || 0,
		methodId: Number(p.get('method')) || 0,
		branchId: Number(p.get('branch')) || 0,
		q: (p.get('q') ?? '').trim().slice(0, 100)
	};
}

/**
 * Someone limited to some branches sees those branches' expenses and the ones they recorded
 * themselves — not the whole business's salaries.
 */
function scoped(scope: Scope, userId: string | undefined): SQL | undefined {
	if (scope === null) return undefined;
	return or(
		scope.length ? inArray(transactions.branchId, scope) : undefined,
		userId ? eq(transactions.createdBy, userId) : undefined
	);
}

function expenseWhere(
	orgId: number,
	f: Pick<ExpenseFilters, 'from' | 'to'> & Partial<ExpenseFilters>,
	viewer: { scope: Scope; userId?: string }
) {
	const like = f.q ? `%${f.q.replace(/[%_\\]/g, '\\$&')}%` : '';
	return and(
		eq(transactions.orgId, orgId),
		eq(transactions.purpose, 'expense'),
		isNull(transactions.deletedAt),
		gte(transactions.occurredOn, f.from),
		lte(transactions.occurredOn, f.to),
		f.categoryId ? eq(transactions.expenseCategoryId, f.categoryId) : undefined,
		f.methodId ? eq(transactions.paymentMethodId, f.methodId) : undefined,
		f.branchId ? eq(transactions.branchId, f.branchId) : undefined,
		scoped(viewer.scope, viewer.userId),
		like
			? or(
					sql`${transactions.party} LIKE ${like}`,
					sql`${transactions.description} LIKE ${like}`,
					sql`${transactions.reference} LIKE ${like}`,
					sql`${transactions.receiptNumber} LIKE ${like}`
				)
			: undefined
	);
}

/** The first receipt photo of each expense, to open from the list. */
const firstAttachment = sql<string | null>`(
	SELECT ${transactionAttachment.fileName} FROM ${transactionAttachment}
	WHERE ${transactionAttachment.transactionId} = ${qualified(transactions, transactions.id)}
		AND ${transactionAttachment.deletedAt} IS NULL
	ORDER BY ${transactionAttachment.id} LIMIT 1
)`;

const payer = alias(user, 'payer');

/** The expenses, newest first, voided ones included (struck through on screen). */
export async function expenseList(
	orgId: number,
	f: ExpenseFilters,
	viewer: { scope: Scope; userId?: string }
) {
	const rows = await db
		.select({
			id: transactions.id,
			occurredOn: transactions.occurredOn,
			direction: transactions.direction,
			amount: transactions.amount,
			withheld: transactions.withheld,
			expenseCategoryId: transactions.expenseCategoryId,
			category: sql<string>`COALESCE(${categoryNameSql()}, ${m.expenses_no_category()})`,
			paymentMethodId: transactions.paymentMethodId,
			method: paymentMethod.name,
			party: transactions.party,
			description: transactions.description,
			reference: transactions.reference,
			receiptNumber: transactions.receiptNumber,
			branchId: transactions.branchId,
			branch: branch.name,
			status: transactions.status,
			voidReason: transactions.voidReason,
			recordedBy: user.name,
			receipt: firstAttachment,
			/** Paid from a staff member's own pocket: owed to them until `reimbursementId`. */
			paidByUserId: transactions.paidByUserId,
			paidBy: payer.name,
			reimbursementId: transactions.reimbursementId
		})
		.from(transactions)
		.leftJoin(expenseCategory, eq(expenseCategory.id, transactions.expenseCategoryId))
		.leftJoin(paymentMethod, eq(paymentMethod.id, transactions.paymentMethodId))
		.leftJoin(branch, eq(branch.id, transactions.branchId))
		.leftJoin(user, eq(user.id, transactions.createdBy))
		.leftJoin(payer, eq(payer.id, transactions.paidByUserId))
		.where(expenseWhere(orgId, f, viewer))
		.orderBy(desc(transactions.occurredOn), desc(transactions.id))
		.limit(3000);

	return rows.map((r) => {
		const sign = r.direction === 'out' ? 1 : -1;
		return {
			...r,
			/** What it cost: the amount and any tax withheld from it. Negative for a refund. */
			total: cents(sign * (Number(r.amount) + Number(r.withheld))),
			voided: r.status === 'void'
		};
	});
}

/** What the expenses on the list add up to, and where the money went. Voided ones never count. */
export function expenseSummary(
	rows: { total: number; voided: boolean; category: string }[],
	f: Pick<ExpenseFilters, 'from' | 'to'>
) {
	const counted = rows.filter((r) => !r.voided);
	const total = cents(counted.reduce((s, r) => s + r.total, 0));
	const byCategory = new Map<string, number>();
	for (const r of counted) byCategory.set(r.category, (byCategory.get(r.category) ?? 0) + r.total);
	const categories = [...byCategory]
		.map(([category, amount]) => ({
			category,
			amount: cents(amount),
			share: total > 0 ? Math.round((amount / total) * 1000) / 10 : 0
		}))
		.sort((a, b) => b.amount - a.amount);
	return {
		total,
		count: counted.length,
		perDay: cents(total / (daysBetween(f.from, f.to) + 1)),
		categories
	};
}

/** The same filters' total over the period just before: "▲ 12% on the 30 days before". */
export async function previousExpenseTotal(
	orgId: number,
	f: ExpenseFilters,
	viewer: { scope: Scope; userId?: string }
) {
	const days = daysBetween(f.from, f.to) + 1;
	const to = addLocalDays(f.from, -1);
	const from = addLocalDays(f.from, -days);
	const [row] = await db
		.select({ total: sql<number>`COALESCE(SUM(${expenseCostSql}), 0)` })
		.from(transactions)
		.where(and(expenseWhere(orgId, { ...f, from, to }, viewer), ne(transactions.status, 'void')));
	return cents(Number(row?.total ?? 0));
}

// ── Writing ───────────────────────────────────────────────────────────────────────────────────

/** A person of this business: whoever is said to have paid from their own pocket. */
export async function staffMember(reader: Reader, orgId: number, userId: string) {
	const [person] = await reader
		.select({ id: user.id, name: user.name })
		.from(user)
		.where(and(eq(user.id, userId), eq(user.orgId, orgId), isNull(user.deletedAt)));
	if (!person) throw new WriteRefused('paidByUserId', m.reimburse_err_person());
	return person;
}

/**
 * Expenses that look like this one, not voided: the same receipt number from the same payee, or
 * the same amount paid to the same payee (or for the same thing) on the same day. The same paper
 * entered twice is the commonest way an expense is counted twice.
 */
export async function likelyDuplicates(
	reader: Reader,
	orgId: number,
	e: {
		amount: number;
		occurredOn: string;
		party: string | null;
		receiptNumber: string | null;
		expenseCategoryId: number;
	},
	excludeId?: number
) {
	const party = e.party?.trim().toLowerCase() || null;
	const receipt = e.receiptNumber?.trim().toLowerCase() || null;
	const samePaper = receipt
		? and(
				sql`LOWER(TRIM(${transactions.receiptNumber})) = ${receipt}`,
				party ? sql`LOWER(TRIM(${transactions.party})) = ${party}` : undefined
			)
		: undefined;
	const sameDay = and(
		eq(transactions.occurredOn, e.occurredOn),
		eq(transactions.amount, e.amount),
		party
			? sql`LOWER(TRIM(${transactions.party})) = ${party}`
			: eq(transactions.expenseCategoryId, e.expenseCategoryId)
	);
	return reader
		.select({
			id: transactions.id,
			occurredOn: transactions.occurredOn,
			amount: transactions.amount
		})
		.from(transactions)
		.where(
			and(
				eq(transactions.orgId, orgId),
				eq(transactions.purpose, 'expense'),
				ne(transactions.status, 'void'),
				isNull(transactions.deletedAt),
				excludeId ? ne(transactions.id, excludeId) : undefined,
				samePaper ? or(samePaper, sameDay) : sameDay
			)
		)
		.limit(3);
}

/** The category is this business's and still in use. */
async function checkCategory(reader: Reader, orgId: number, categoryId: number) {
	const [row] = await reader
		.select({ id: expenseCategory.id })
		.from(expenseCategory)
		.where(
			and(
				eq(expenseCategory.id, categoryId),
				eq(expenseCategory.orgId, orgId),
				isNull(expenseCategory.deletedAt)
			)
		);
	if (!row) throw new WriteRefused('expenseCategoryId', m.expenses_v_category());
}

/**
 * The values of an expense transaction from the form, after the money book's own checks (the
 * method, the branch, a reference used twice). Throws `WriteRefused` naming the field at fault.
 */
export async function expenseValues(
	orgId: number,
	data: {
		amount: number;
		expenseCategoryId: number;
		occurredOn: string;
		paymentMethodId: number;
		party: string;
		description: string;
		reference: string;
		receiptNumber: string;
		branchId: number;
		/** A staff member who paid it from their own pocket; empty when the business paid. */
		paidByUserId?: string;
		/** Recorded although it looks like one already recorded. */
		confirmDuplicate?: boolean;
	},
	excludeId?: number,
	reader: Reader = db
) {
	await checkCategory(reader, orgId, data.expenseCategoryId);
	const paidBy = data.paidByUserId ? await staffMember(reader, orgId, data.paidByUserId) : null;
	const checked = await checkTransaction(
		{
			...data,
			direction: 'out',
			purpose: 'expense',
			// Out of someone's pocket: none of the business's methods moved.
			paymentMethodId: paidBy ? 0 : data.paymentMethodId
		},
		orgId,
		excludeId,
		reader as typeof db
	);
	if (!data.confirmDuplicate) {
		const twins = await likelyDuplicates(
			reader,
			orgId,
			{ ...checked, expenseCategoryId: data.expenseCategoryId },
			excludeId
		);
		if (twins.length) {
			throw new WriteRefused(
				'confirmDuplicate',
				m.expenses_duplicate({
					list: twins.map((t) => `#${t.id} (${ethiopianDay(t.occurredOn)})`).join(', ')
				})
			);
		}
	}
	return {
		paidByUserId: paidBy?.id ?? null,
		direction: checked.direction,
		amount: checked.amount,
		occurredOn: checked.occurredOn,
		paymentMethodId: checked.paymentMethodId,
		purpose: checked.purpose,
		expenseCategoryId: data.expenseCategoryId,
		receiptNumber: checked.receiptNumber,
		reference: checked.reference,
		party: checked.party,
		description: checked.description,
		branchId: checked.branchId
	};
}

/**
 * The expense to correct or void: this business's, an expense, and still open to change. A
 * verified one was checked against the statement; only an owner may change it.
 */
export async function editableExpense(orgId: number, id: number, isOwner: boolean) {
	const txn = await orgTransaction(orgId, id);
	if (txn.purpose !== 'expense') throw new WriteRefused(null, m.expenses_not_an_expense());
	if (txn.status === 'void') throw new WriteRefused(null, m.sales_already_void());
	await assertOpen(orgId, txn.occurredOn);
	const blocked = voidBlocker(txn);
	if (blocked) throw new WriteRefused(null, blocked);
	if (txn.status === 'verified' && !isOwner) {
		throw new WriteRefused(null, m.sales_tx_verified_locked());
	}
	return txn;
}
