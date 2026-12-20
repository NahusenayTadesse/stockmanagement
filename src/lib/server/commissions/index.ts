/**
 * Sales people, promo codes and commission: the lists, the statement of what each person earned
 * and is owed, paying them, and changing who gets the credit for a sale.
 *
 *   owed = commission on their sales − what returns took back + month bonuses + corrections
 *        − what was already paid
 *
 * What a sale earned is written when it is posted (`./earn`), so a rate changed later never
 * changes it. A month's bonus is worked out from the month's sales, and written down when it is
 * paid. A payment is one transaction (`purpose` commission) covering the entries it paid; voiding
 * it makes them owed again.
 */
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { recordAudit, type AuditRequest } from '@nahu/admin-kit/server/audit';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { db } from '$lib/server/db';
import type { Tx } from '$lib/server/stock/ledger';
import {
	category,
	commissionEntry,
	commissionRule,
	commissionTier,
	item,
	organization,
	paymentMethod,
	promoCode,
	saleShare,
	salesPerson,
	stockDocument,
	stockDocumentLine,
	transactions,
	user
} from '$lib/server/db/schema';
import { lineNetSql } from '$lib/server/tax';
import { checkTransaction } from '$lib/server/transactions';
import { closedReason } from '$lib/server/closedBooks';
import { creditSummary } from '$lib/server/credit';
import { monthName, monthRange, taxMonthOf } from '$lib/server/taxOwed';
import { nameOf, notify } from '$lib/server/notify';
import { sendSms } from '$lib/server/sms';
import { earnCommission, settingsOf } from './earn';
import { saveShares, salesPersonRow } from './sale';
import {
	bonusFor,
	checkShares,
	tiersFor,
	type CommissionSettings,
	type Share
} from '$lib/commissions';
import { cents } from '$lib/money';
import { formatETB } from '@nahu/admin-kit/global';
import { localToday } from '@nahu/admin-kit/time';
import { hasFeature } from '$lib/server/features';
import { hasPermission } from '@nahu/admin-kit/server/permissions';
import { usableCodes } from './sale';
import { salesPersonOfUser } from './earn';
import { m } from '$lib/paraglide/messages.js';

export { earnCommission, settingsOf, salesPersonOfUser } from './earn';
export {
	findPromo,
	promoCodes,
	promoProblemText,
	saleCredit,
	saveShares,
	usableCodes,
	salesPersonRow
} from './sale';

type Reader = Pick<typeof db, 'select'>;

// ── Sales people ──────────────────────────────────────────────────────────────────────────────

/** Everyone who sells or sold for the business, with their codes and how they are doing. */
export async function salesPeople(orgId: number, today: string, reader: Reader = db) {
	const people = await reader
		.select({
			id: salesPerson.id,
			name: salesPerson.name,
			phone: salesPerson.phone,
			userId: salesPerson.userId,
			login: user.name,
			monthlyTarget: salesPerson.monthlyTarget,
			tin: salesPerson.tin,
			note: salesPerson.note,
			isActive: salesPerson.isActive
		})
		.from(salesPerson)
		.leftJoin(user, eq(user.id, salesPerson.userId))
		.where(and(eq(salesPerson.orgId, orgId), isNull(salesPerson.deletedAt)))
		.orderBy(desc(salesPerson.isActive), asc(salesPerson.name));
	if (!people.length) return [];

	const ids = people.map((p) => p.id);
	const month = monthRange(taxMonthOf(today));
	const [codes, monthSales, owed] = await Promise.all([
		reader
			.select({ salesPersonId: promoCode.salesPersonId, code: promoCode.code })
			.from(promoCode)
			.where(
				and(
					eq(promoCode.orgId, orgId),
					inArray(promoCode.salesPersonId, ids),
					eq(promoCode.isActive, true),
					isNull(promoCode.deletedAt)
				)
			),
		creditedSales(orgId, { from: month.from, to: today }, reader),
		reader
			.select({
				salesPersonId: commissionEntry.salesPersonId,
				amount: sql<number>`SUM(${commissionEntry.amount})`
			})
			.from(commissionEntry)
			.where(and(eq(commissionEntry.orgId, orgId), isNull(commissionEntry.payoutId)))
			.groupBy(commissionEntry.salesPersonId)
	]);
	return people.map((p) => {
		const s = monthSales.get(p.id);
		return {
			...p,
			kind: p.userId ? ('staff' as const) : ('outside' as const),
			codes: codes.filter((c) => c.salesPersonId === p.id).map((c) => c.code),
			monthSales: s?.sales ?? 0,
			monthCount: s?.count ?? 0,
			owed: cents(Number(owed.find((o) => o.salesPersonId === p.id)?.amount ?? 0))
		};
	});
}

/** Active sales people, for the pickers: name, and phone or login as the second line. */
export async function salesPersonOptions(orgId: number, reader: Reader = db) {
	const rows = await reader
		.select({
			id: salesPerson.id,
			name: salesPerson.name,
			phone: salesPerson.phone,
			userId: salesPerson.userId
		})
		.from(salesPerson)
		.where(
			and(
				eq(salesPerson.orgId, orgId),
				eq(salesPerson.isActive, true),
				isNull(salesPerson.deletedAt)
			)
		)
		.orderBy(asc(salesPerson.name));
	return rows.map((r) => ({
		value: r.id,
		name: r.name,
		description: r.phone ?? undefined,
		userId: r.userId
	}));
}

/** One sales person of this business, or a refusal naming the field. */
export async function salesPersonIn(
	orgId: number,
	id: number,
	reader: Reader,
	field = 'salesPersonId'
) {
	const row = await salesPersonRow(orgId, id, reader);
	if (!row) throw new WriteRefused(field, m.commission_err_no_person());
	return row;
}

/** Staff not yet sales people, to add as one. */
export async function staffNotSelling(orgId: number, reader: Reader = db) {
	return reader
		.select({ value: user.id, name: user.name })
		.from(user)
		.where(
			and(
				eq(user.orgId, orgId),
				eq(user.isActive, true),
				isNull(user.deletedAt),
				sql`NOT EXISTS (SELECT 1 FROM ${salesPerson} sp WHERE sp.user_id = ${user.id} AND sp.org_id = ${orgId} AND sp.deleted_at IS NULL)`
			)
		)
		.orderBy(asc(user.name));
}

/**
 * Sales credited to each sales person over a period, before VAT and less returns: a shared sale
 * counts each person's share. By sales person id.
 */
export async function creditedSales(
	orgId: number,
	range: { from: string; to: string; branchIds?: number[] | null },
	reader: Reader = db
) {
	const person = sql<number>`COALESCE(${saleShare.salesPersonId}, ${stockDocument.salesPersonId})`;
	const share = sql`COALESCE(${saleShare.share}, 100) / 100`;
	const sign = sql`CASE WHEN ${stockDocument.type} = 'sales_return' THEN -1 ELSE 1 END`;
	const rows = await reader
		.select({
			salesPersonId: person,
			sales: sql<number>`SUM(${sign} * ${lineNetSql} * ${share})`,
			count: sql<number>`COUNT(DISTINCT CASE WHEN ${stockDocument.type} = 'issue' THEN ${stockDocument.id} END)`
		})
		.from(stockDocumentLine)
		.innerJoin(stockDocument, eq(stockDocument.id, stockDocumentLine.documentId))
		.leftJoin(
			saleShare,
			eq(saleShare.documentId, sql`COALESCE(${stockDocument.returnOfId}, ${stockDocument.id})`)
		)
		.where(
			and(
				eq(stockDocument.orgId, orgId),
				inArray(stockDocument.type, ['issue', 'sales_return']),
				eq(stockDocument.status, 'posted'),
				isNull(stockDocument.deletedAt),
				isNull(stockDocumentLine.deletedAt),
				isNotNull(stockDocumentLine.unitPrice),
				gte(stockDocument.docDate, range.from),
				lte(stockDocument.docDate, range.to),
				range.branchIds ? inArray(stockDocument.branchId, range.branchIds) : undefined,
				or(isNotNull(stockDocument.salesPersonId), isNotNull(saleShare.id))
			)
		)
		.groupBy(person);
	return new Map(
		rows.map((r) => [
			Number(r.salesPersonId),
			{ sales: cents(Number(r.sales)), count: Number(r.count) }
		])
	);
}

/**
 * What a sale screen needs to say who sold and take a promo code: the people, today's codes,
 * the business's settings, and the seller's own sales person. Null while the business does not
 * use sales people.
 */
export async function saleScreenCredit(locals: App.Locals) {
	if (!hasFeature(locals, 'commissions') || !locals.orgId) return null;
	const orgId = locals.orgId;
	const today = localToday();
	const settings = await settingsOf(orgId, db);
	const [people, codes, me] = await Promise.all([
		salesPersonOptions(orgId),
		settings.promoCodes ? usableCodes(orgId, today) : Promise.resolve([]),
		locals.user ? salesPersonOfUser(orgId, locals.user.id, db) : Promise.resolve(null)
	]);
	return {
		people,
		codes,
		me,
		showAtSale: settings.showAtSale,
		split: settings.split,
		promoCodes: settings.promoCodes,
		/** Nobody picked: the seller is credited. */
		creditsRecorder: settings.creditRecorder && settings.staff,
		canAddPerson: hasPermission(locals, 'commissions.manage')
	};
}

// ── Rules and tiers ───────────────────────────────────────────────────────────────────────────

/** Every rule, with the names of whom and what it is for. */
export async function commissionRules(
	orgId: number,
	filter: { itemId?: number; salesPersonId?: number } = {},
	reader: Reader = db
) {
	const rows = await reader
		.select({
			id: commissionRule.id,
			salesPersonId: commissionRule.salesPersonId,
			person: salesPerson.name,
			itemId: commissionRule.itemId,
			item: sql<
				string | null
			>`IF(${item.variantLabel} IS NULL, ${item.name}, CONCAT(${item.name}, ' — ', ${item.variantLabel}))`,
			itemImage: item.image,
			categoryId: commissionRule.categoryId,
			category: category.name,
			basis: commissionRule.basis,
			rate: commissionRule.rate,
			validFrom: commissionRule.validFrom,
			validTo: commissionRule.validTo,
			note: commissionRule.note,
			isActive: commissionRule.isActive
		})
		.from(commissionRule)
		.leftJoin(salesPerson, eq(salesPerson.id, commissionRule.salesPersonId))
		.leftJoin(item, eq(item.id, commissionRule.itemId))
		.leftJoin(category, eq(category.id, commissionRule.categoryId))
		.where(
			and(
				eq(commissionRule.orgId, orgId),
				isNull(commissionRule.deletedAt),
				filter.itemId ? eq(commissionRule.itemId, filter.itemId) : undefined,
				filter.salesPersonId ? eq(commissionRule.salesPersonId, filter.salesPersonId) : undefined
			)
		)
		.orderBy(desc(commissionRule.isActive), asc(commissionRule.id));
	return rows.map((r) => ({ ...r, rate: Number(r.rate) }));
}

/** The monthly bonus tiers, the business's and each person's. */
export async function commissionTiers(orgId: number, reader: Reader = db) {
	return reader
		.select({
			id: commissionTier.id,
			salesPersonId: commissionTier.salesPersonId,
			person: salesPerson.name,
			threshold: commissionTier.threshold,
			bonusPercent: commissionTier.bonusPercent,
			bonusAmount: commissionTier.bonusAmount,
			isActive: commissionTier.isActive
		})
		.from(commissionTier)
		.leftJoin(salesPerson, eq(salesPerson.id, commissionTier.salesPersonId))
		.where(and(eq(commissionTier.orgId, orgId), isNull(commissionTier.deletedAt)))
		.orderBy(asc(commissionTier.salesPersonId), asc(commissionTier.threshold));
}

// ── The statement ─────────────────────────────────────────────────────────────────────────────

/**
 * Entries not yet payable because the business pays commission on a sale on credit only once the
 * customer paid for it: those of sales (and their returns) still open on the customer's account.
 */
async function waitingSales(orgId: number, today: string, reader: Reader) {
	const open = new Set<number>();
	for (const c of await creditSummary(orgId, today, reader)) {
		for (const o of c.open) open.add(o.id);
	}
	return open;
}

type EntryRow = {
	id: number;
	salesPersonId: number;
	kind: 'sale' | 'return' | 'bonus' | 'adjustment';
	documentId: number | null;
	saleId: number | null;
	amount: number;
	sales: number;
	earnedOn: string;
	month: string | null;
	payoutId: number | null;
};

async function entriesOf(
	orgId: number,
	where: { salesPersonId?: number; from?: string; to?: string; unpaidOnly?: boolean },
	reader: Reader
): Promise<EntryRow[]> {
	const rows = await reader
		.select({
			id: commissionEntry.id,
			salesPersonId: commissionEntry.salesPersonId,
			kind: commissionEntry.kind,
			documentId: commissionEntry.documentId,
			saleId: sql<number | null>`COALESCE(${stockDocument.returnOfId}, ${stockDocument.id})`,
			amount: commissionEntry.amount,
			sales: commissionEntry.sales,
			earnedOn: commissionEntry.earnedOn,
			month: commissionEntry.month,
			payoutId: commissionEntry.payoutId
		})
		.from(commissionEntry)
		.leftJoin(stockDocument, eq(stockDocument.id, commissionEntry.documentId))
		.where(
			and(
				eq(commissionEntry.orgId, orgId),
				where.salesPersonId ? eq(commissionEntry.salesPersonId, where.salesPersonId) : undefined,
				where.from ? gte(commissionEntry.earnedOn, where.from) : undefined,
				where.to ? lte(commissionEntry.earnedOn, where.to) : undefined,
				where.unpaidOnly ? isNull(commissionEntry.payoutId) : undefined
			)
		);
	return rows.map((r) => ({ ...r, saleId: r.saleId === null ? null : Number(r.saleId) }));
}

/**
 * The months between `from` and `to` whose bonus is owed and not yet written down: each ended
 * month's bonus from its sales, less what was already written for it. By person and month.
 */
async function bonusesDue(
	orgId: number,
	range: { from: string; to: string; today: string; salesPersonId?: number },
	reader: Reader
) {
	const tiers = (await commissionTiers(orgId, reader)).filter((t) => t.isActive);
	if (!tiers.length) return [];
	const months: string[] = [];
	for (let key = taxMonthOf(range.from); ;) {
		months.push(key);
		const r = monthRange(key);
		if (r.to >= range.to) break;
		key = taxMonthOf(nextDay(r.to));
	}
	const recorded = await reader
		.select({
			salesPersonId: commissionEntry.salesPersonId,
			month: commissionEntry.month,
			amount: sql<number>`SUM(${commissionEntry.amount})`
		})
		.from(commissionEntry)
		.where(
			and(
				eq(commissionEntry.orgId, orgId),
				eq(commissionEntry.kind, 'bonus'),
				inArray(commissionEntry.month, months)
			)
		)
		.groupBy(commissionEntry.salesPersonId, commissionEntry.month);

	const out: {
		salesPersonId: number;
		month: string;
		monthName: string;
		sales: number;
		earned: number;
		recorded: number;
		due: number;
		/** The month is over: its bonus can be paid. */
		ended: boolean;
		threshold: number;
	}[] = [];
	for (const key of months) {
		const r = monthRange(key);
		const sales = await creditedSales(orgId, { from: r.from, to: r.to }, reader);
		const ids = new Set([
			...sales.keys(),
			...recorded.filter((x) => x.month === key).map((x) => x.salesPersonId)
		]);
		for (const id of ids) {
			if (range.salesPersonId && id !== range.salesPersonId) continue;
			const monthSales = sales.get(id)?.sales ?? 0;
			const { tier, amount } = bonusFor(tiersFor(tiers, id), monthSales);
			const had = cents(
				Number(recorded.find((x) => x.month === key && x.salesPersonId === id)?.amount ?? 0)
			);
			if (!amount && !had) continue;
			out.push({
				salesPersonId: id,
				month: key,
				monthName: monthName(key),
				sales: monthSales,
				earned: amount,
				recorded: had,
				due: cents(amount - had),
				ended: r.to < range.today,
				threshold: tier?.threshold ?? 0
			});
		}
	}
	return out;
}

function nextDay(day: string) {
	const d = new Date(`${day}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + 1);
	return d.toISOString().slice(0, 10);
}

export type StatementRow = Awaited<ReturnType<typeof commissionStatement>>['people'][number];

/**
 * The calculator: for each person, over the period, what they sold and earned, and — whenever it
 * was earned — what is owed now, what is waiting for customers to pay, and what was paid.
 */
export async function commissionStatement(
	orgId: number,
	range: { from: string; to: string; today: string; salesPersonId?: number },
	reader: Reader = db
) {
	const settings = await settingsOf(orgId, reader as Tx);
	const [people, sales, period, unpaid, bonuses, paidRows] = await Promise.all([
		salesPeople(orgId, range.today, reader),
		creditedSales(orgId, range, reader),
		entriesOf(
			orgId,
			{ from: range.from, to: range.to, salesPersonId: range.salesPersonId },
			reader
		),
		entriesOf(orgId, { unpaidOnly: true, salesPersonId: range.salesPersonId }, reader),
		bonusesDue(orgId, range, reader),
		reader
			.select({
				salesPersonId: transactions.salesPersonId,
				amount: sql<number>`SUM(${transactions.amount} + ${transactions.withheld})`
			})
			.from(transactions)
			.where(
				and(
					eq(transactions.orgId, orgId),
					eq(transactions.purpose, 'commission'),
					ne(transactions.status, 'void'),
					isNull(transactions.deletedAt),
					gte(transactions.occurredOn, range.from),
					lte(transactions.occurredOn, range.to)
				)
			)
			.groupBy(transactions.salesPersonId)
	]);
	const waiting =
		settings.earnWhen === 'paid' ? await waitingSales(orgId, range.today, reader) : null;
	const isWaiting = (e: EntryRow) =>
		waiting !== null &&
		e.saleId !== null &&
		(e.kind === 'sale' || e.kind === 'return') &&
		waiting.has(e.saleId);

	const sum = (rows: EntryRow[]) => cents(rows.reduce((s, r) => s + Number(r.amount), 0));
	const rows = people
		.filter((p) => !range.salesPersonId || p.id === range.salesPersonId)
		.map((p) => {
			const mine = period.filter((e) => e.salesPersonId === p.id);
			const open = unpaid.filter((e) => e.salesPersonId === p.id);
			const myBonuses = bonuses.filter((b) => b.salesPersonId === p.id);
			const bonusDue = cents(myBonuses.filter((b) => b.ended).reduce((s, b) => s + b.due, 0));
			const owedEntries = sum(open.filter((e) => !isWaiting(e)));
			return {
				id: p.id,
				name: p.name,
				kind: p.kind,
				phone: p.phone,
				isActive: p.isActive,
				codes: p.codes,
				sales: sales.get(p.id)?.sales ?? 0,
				count: sales.get(p.id)?.count ?? 0,
				earned: sum(mine.filter((e) => e.kind === 'sale')),
				takenBack: sum(mine.filter((e) => e.kind === 'return')),
				bonus: cents(
					sum(mine.filter((e) => e.kind === 'bonus')) + myBonuses.reduce((s, b) => s + b.due, 0)
				),
				adjustments: sum(mine.filter((e) => e.kind === 'adjustment')),
				paid: cents(Number(paidRows.find((x) => x.salesPersonId === p.id)?.amount ?? 0)),
				/** Payable now: earned, not paid, not waiting on a customer, plus ended months' bonuses. */
				owed: cents(owedEntries + bonusDue),
				waiting: sum(open.filter(isWaiting)),
				/** This month's bonus so far, not payable until the month ends. */
				bonusSoFar: cents(myBonuses.filter((b) => !b.ended).reduce((s, b) => s + b.due, 0)),
				monthlyTarget: p.monthlyTarget
			};
		})
		.map((r) => ({ ...r, total: cents(r.earned + r.takenBack + r.bonus + r.adjustments) }));
	const show = rows.filter(
		(r) => r.isActive || r.sales || r.total || r.owed || r.paid || r.waiting
	);
	const total = (key: 'sales' | 'total' | 'owed' | 'paid' | 'waiting') =>
		cents(show.reduce((s, r) => s + r[key], 0));
	return {
		settings,
		people: show,
		bonuses,
		totals: {
			sales: total('sales'),
			earned: total('total'),
			owed: total('owed'),
			paid: total('paid'),
			waiting: total('waiting')
		}
	};
}

/** One person's entries over a period, newest first, with the sale and item they came from. */
export async function personEntries(
	orgId: number,
	salesPersonId: number,
	range: { from: string; to: string },
	reader: Reader = db
) {
	const rows = await reader
		.select({
			id: commissionEntry.id,
			kind: commissionEntry.kind,
			earnedOn: commissionEntry.earnedOn,
			documentId: commissionEntry.documentId,
			saleId: sql<number | null>`COALESCE(${stockDocument.returnOfId}, ${stockDocument.id})`,
			number: stockDocument.number,
			item: sql<
				string | null
			>`IF(${item.variantLabel} IS NULL, ${item.name}, CONCAT(${item.name}, ' — ', ${item.variantLabel}))`,
			basis: commissionEntry.basis,
			rate: commissionEntry.rate,
			sales: commissionEntry.sales,
			quantity: commissionEntry.quantity,
			share: commissionEntry.share,
			amount: commissionEntry.amount,
			month: commissionEntry.month,
			note: commissionEntry.note,
			payoutId: commissionEntry.payoutId
		})
		.from(commissionEntry)
		.leftJoin(stockDocument, eq(stockDocument.id, commissionEntry.documentId))
		.leftJoin(item, eq(item.id, commissionEntry.itemId))
		.where(
			and(
				eq(commissionEntry.orgId, orgId),
				eq(commissionEntry.salesPersonId, salesPersonId),
				or(
					and(gte(commissionEntry.earnedOn, range.from), lte(commissionEntry.earnedOn, range.to)),
					isNull(commissionEntry.payoutId)
				)
			)
		)
		.orderBy(desc(commissionEntry.earnedOn), desc(commissionEntry.id))
		.limit(1000);
	return rows.map((r) => ({
		...r,
		saleId: r.saleId === null ? null : Number(r.saleId),
		rate: r.rate === null ? null : Number(r.rate)
	}));
}

/** Commission payments, newest first: everyone's, or one person's. */
export async function commissionPayments(
	orgId: number,
	salesPersonId: number | null = null,
	reader: Reader = db
) {
	return reader
		.select({
			id: transactions.id,
			occurredOn: transactions.occurredOn,
			amount: transactions.amount,
			withheld: transactions.withheld,
			party: transactions.party,
			salesPersonId: transactions.salesPersonId,
			method: paymentMethod.name,
			reference: transactions.reference,
			status: transactions.status
		})
		.from(transactions)
		.leftJoin(paymentMethod, eq(paymentMethod.id, transactions.paymentMethodId))
		.where(
			and(
				eq(transactions.orgId, orgId),
				eq(transactions.purpose, 'commission'),
				isNull(transactions.deletedAt),
				salesPersonId ? eq(transactions.salesPersonId, salesPersonId) : undefined
			)
		)
		.orderBy(desc(transactions.occurredOn), desc(transactions.id))
		.limit(200);
}

// ── Paying ────────────────────────────────────────────────────────────────────────────────────

/** Tax to keep back from a payout to someone from outside, by the business's settings. */
export function withholdingOn(
	settings: CommissionSettings,
	person: { userId: string | null },
	amount: number
) {
	if (person.userId || !settings.withholdPercent || amount < settings.withholdOver) return 0;
	return cents((amount * settings.withholdPercent) / 100);
}

/**
 * Pays one person everything payable earned up to `upTo` (ended months' bonuses written down
 * first), as one payment out of `methodId`. Tax is kept back from an outsider when the business
 * withholds it. Refused when nothing is owed.
 */
export async function payCommission(
	tx: Tx,
	event: AuditRequest,
	orgId: number,
	input: {
		salesPersonId: number;
		upTo: string;
		methodId: number;
		occurredOn: string;
		reference: string;
		today: string;
	}
) {
	const person = await salesPersonIn(orgId, input.salesPersonId, tx);
	const settings = await settingsOf(orgId, tx);
	const userId = event.locals.user?.id ?? null;

	// Ended months' bonuses, written down so they are paid once.
	const firstUnpaid = await tx
		.select({ day: sql<string | null>`MIN(${commissionEntry.earnedOn})` })
		.from(commissionEntry)
		.where(
			and(
				eq(commissionEntry.orgId, orgId),
				eq(commissionEntry.salesPersonId, person.id),
				isNull(commissionEntry.payoutId)
			)
		);
	const from =
		firstUnpaid[0]?.day && firstUnpaid[0].day < input.upTo ? firstUnpaid[0].day : input.upTo;
	const bonuses = (
		await bonusesDue(
			orgId,
			{ from, to: input.upTo, today: input.today, salesPersonId: person.id },
			tx
		)
	).filter((b) => b.ended && b.due !== 0);
	for (const b of bonuses) {
		await tx.insert(commissionEntry).values({
			orgId,
			salesPersonId: person.id,
			kind: 'bonus',
			amount: b.due,
			sales: b.sales,
			earnedOn: monthRange(b.month).to,
			month: b.month,
			note: m.commission_bonus_note({ month: b.monthName }),
			createdBy: userId
		});
	}

	const waiting = settings.earnWhen === 'paid' ? await waitingSales(orgId, input.today, tx) : null;
	const open = (
		await entriesOf(orgId, { salesPersonId: person.id, unpaidOnly: true, to: input.upTo }, tx)
	).filter(
		(e) =>
			!(
				waiting &&
				e.saleId !== null &&
				(e.kind === 'sale' || e.kind === 'return') &&
				waiting.has(e.saleId)
			)
	);
	const total = cents(open.reduce((s, e) => s + Number(e.amount), 0));
	if (!(total > 0))
		throw new WriteRefused(null, m.commission_err_nothing_owed({ name: person.name }));

	const withheld = withholdingOn(settings, person, total);
	const checked = await checkTransaction(
		{
			direction: 'out',
			amount: cents(total - withheld),
			occurredOn: input.occurredOn,
			paymentMethodId: input.methodId,
			purpose: 'commission',
			reference: input.reference,
			description: m.commission_pay_description({ count: open.length }),
			party: person.name,
			withheld
		},
		orgId,
		undefined,
		tx
	);
	if (!checked.paymentMethodId) throw new WriteRefused('methodId', m.sales_err_choose_method());
	const values = {
		...checked,
		purpose: 'commission' as const,
		salesPersonId: person.id,
		orgId,
		createdBy: userId
	};
	const [row] = await tx.insert(transactions).values(values).$returningId();
	await recordAudit(tx, event, {
		table: 'transactions',
		recordId: row.id,
		action: 'create',
		after: values
	});
	await tx
		.update(commissionEntry)
		.set({ payoutId: row.id })
		.where(
			inArray(
				commissionEntry.id,
				open.map((e) => e.id)
			)
		);

	if (person.userId) {
		const [method] = await tx
			.select({ name: paymentMethod.name })
			.from(paymentMethod)
			.where(eq(paymentMethod.id, checked.paymentMethodId));
		await notify(
			tx,
			orgId,
			[person.userId],
			{
				kind: 'commission.paid',
				params: { amount: total, method: method?.name ?? '', by: await nameOf(tx, userId) },
				href: null
			},
			userId
		);
	}
	return { id: row.id, amount: total, withheld, name: person.name, count: open.length };
}

/** What a voided commission payment paid is owed again; the bonuses it wrote down go. */
export async function releaseCommission(tx: Tx, event: AuditRequest, paymentId: number) {
	await tx
		.delete(commissionEntry)
		.where(and(eq(commissionEntry.payoutId, paymentId), eq(commissionEntry.kind, 'bonus')));
	const rows = await tx
		.select({ id: commissionEntry.id })
		.from(commissionEntry)
		.where(eq(commissionEntry.payoutId, paymentId));
	if (!rows.length) return 0;
	await tx
		.update(commissionEntry)
		.set({ payoutId: null })
		.where(eq(commissionEntry.payoutId, paymentId));
	await recordAudit(tx, event, {
		table: 'transactions',
		recordId: paymentId,
		action: 'update',
		before: { paid: rows.length },
		after: { released: rows.length }
	});
	return rows.length;
}

/** A correction by hand: more for someone (a prize, a missed sale) or less (a mistake). */
export async function adjustCommission(
	tx: Tx,
	event: AuditRequest,
	orgId: number,
	input: { salesPersonId: number; amount: number; earnedOn: string; note: string }
) {
	const person = await salesPersonIn(orgId, input.salesPersonId, tx);
	if (!input.amount) throw new WriteRefused('amount', m.commission_err_amount());
	const closed = await closedReason(orgId, input.earnedOn, tx);
	if (closed) throw new WriteRefused('earnedOn', closed);
	const values = {
		orgId,
		salesPersonId: person.id,
		kind: 'adjustment' as const,
		amount: cents(input.amount),
		earnedOn: input.earnedOn,
		note: input.note,
		createdBy: event.locals.user?.id ?? null
	};
	const [row] = await tx.insert(commissionEntry).values(values).$returningId();
	await recordAudit(tx, event, {
		table: 'commission_entry',
		recordId: row.id,
		action: 'create',
		after: values
	});
	return { id: row.id, name: person.name };
}

// ── Changing who sold ─────────────────────────────────────────────────────────────────────────

/**
 * Credits a posted sale (and its returns) to someone else — or to several people, or nobody.
 * What it earned is worked out again at the rates of its day. Refused once any of it was paid
 * (that payment is voided first) or when its month is closed.
 */
export async function recreditSale(
	tx: Tx,
	event: AuditRequest,
	orgId: number,
	input: { saleId: number; salesPersonId: number | null; shares: Share[] }
) {
	const [sale] = await tx
		.select()
		.from(stockDocument)
		.where(
			and(
				eq(stockDocument.id, input.saleId),
				eq(stockDocument.orgId, orgId),
				eq(stockDocument.type, 'issue'),
				inArray(stockDocument.status, ['draft', 'posted'])
			)
		)
		.for('update');
	if (!sale) throw new WriteRefused(null, m.commission_err_no_sale());
	// A draft earns nothing yet: who sold it is only written down, for when it is posted.
	if (sale.status === 'draft') {
		const checked = input.shares.length > 1 ? checkShares(input.shares) : [];
		if (!checked) throw new WriteRefused('shares', m.commission_err_shares());
		const personId = checked.length ? checked[0].salesPersonId : input.salesPersonId;
		for (const id of new Set([personId, ...checked.map((s) => s.salesPersonId)])) {
			if (id) await salesPersonIn(orgId, id, tx);
		}
		await tx
			.update(stockDocument)
			.set({ salesPersonId: personId })
			.where(eq(stockDocument.id, sale.id));
		await saveShares(tx, orgId, sale.id, checked);
		return { salesPersonId: personId };
	}
	const closed = await closedReason(orgId, sale.docDate, tx);
	if (closed) throw new WriteRefused(null, closed);

	const returns = await tx
		.select({ id: stockDocument.id })
		.from(stockDocument)
		.where(
			and(
				eq(stockDocument.returnOfId, sale.id),
				eq(stockDocument.type, 'sales_return'),
				eq(stockDocument.status, 'posted')
			)
		)
		.orderBy(asc(stockDocument.id));
	const docIds = [sale.id, ...returns.map((r) => r.id)];
	const [paid] = await tx
		.select({ payoutId: commissionEntry.payoutId })
		.from(commissionEntry)
		.where(and(inArray(commissionEntry.documentId, docIds), isNotNull(commissionEntry.payoutId)))
		.limit(1);
	if (paid) throw new WriteRefused(null, m.commission_err_already_paid({ id: paid.payoutId! }));

	let shares = input.shares;
	let personId = input.salesPersonId;
	if (shares.length > 1) {
		const checked = checkShares(shares);
		if (!checked) throw new WriteRefused('shares', m.commission_err_shares());
		shares = checked;
		personId = checked[0].salesPersonId;
	} else shares = [];
	for (const id of new Set([personId, ...shares.map((s) => s.salesPersonId)])) {
		if (id) await salesPersonIn(orgId, id, tx);
	}

	await tx.delete(commissionEntry).where(inArray(commissionEntry.documentId, docIds));
	await tx
		.update(stockDocument)
		.set({ salesPersonId: personId })
		.where(inArray(stockDocument.id, docIds));
	await saveShares(tx, orgId, sale.id, shares);
	await recordAudit(tx, event, {
		table: 'stock_document',
		recordId: sale.id,
		action: 'update',
		before: { salesPersonId: sale.salesPersonId },
		after: { salesPersonId: personId, shares }
	});
	// Nobody: and the recorder is not credited by default after someone took it off them.
	if (personId) {
		for (const id of docIds)
			await earnCommission(tx, { orgId, documentId: id, userId: event.locals.user?.id });
	}
	return { salesPersonId: personId };
}

/** Who a sale is credited to, its shares, its code and what it earned: for the sale's page. */
export async function saleCreditOf(orgId: number, saleId: number, reader: Reader = db) {
	const [doc] = await reader
		.select({
			salesPersonId: stockDocument.salesPersonId,
			person: salesPerson.name,
			promoCodeId: stockDocument.promoCodeId,
			code: promoCode.code,
			discountPercent: promoCode.discountPercent
		})
		.from(stockDocument)
		.leftJoin(salesPerson, eq(salesPerson.id, stockDocument.salesPersonId))
		.leftJoin(promoCode, eq(promoCode.id, stockDocument.promoCodeId))
		.where(and(eq(stockDocument.id, saleId), eq(stockDocument.orgId, orgId)));
	if (!doc) return null;
	const [shares, earned] = await Promise.all([
		reader
			.select({
				salesPersonId: saleShare.salesPersonId,
				name: salesPerson.name,
				share: saleShare.share
			})
			.from(saleShare)
			.innerJoin(salesPerson, eq(salesPerson.id, saleShare.salesPersonId))
			.where(eq(saleShare.documentId, saleId)),
		reader
			.select({
				salesPersonId: commissionEntry.salesPersonId,
				name: salesPerson.name,
				amount: sql<number>`SUM(${commissionEntry.amount})`,
				paid: sql<number>`MAX(${commissionEntry.payoutId})`
			})
			.from(commissionEntry)
			.innerJoin(salesPerson, eq(salesPerson.id, commissionEntry.salesPersonId))
			.leftJoin(stockDocument, eq(stockDocument.id, commissionEntry.documentId))
			.where(
				and(
					eq(commissionEntry.orgId, orgId),
					or(eq(stockDocument.id, saleId), eq(stockDocument.returnOfId, saleId))
				)
			)
			.groupBy(commissionEntry.salesPersonId, salesPerson.name)
	]);
	return {
		...doc,
		shares,
		earned: earned.map((e) => ({
			...e,
			amount: cents(Number(e.amount)),
			paid: e.paid !== null && Number(e.paid) > 0
		}))
	};
}

/** Saves the business's commission settings. */
export async function saveSettings(
	tx: Tx,
	event: AuditRequest,
	orgId: number,
	settings: CommissionSettings
) {
	const before = await settingsOf(orgId, tx);
	await tx
		.update(organization)
		.set({ commissionSettings: settings })
		.where(eq(organization.id, orgId));
	await recordAudit(tx, event, {
		table: 'organization',
		recordId: orgId,
		action: 'update',
		before: { commissionSettings: before },
		after: { commissionSettings: settings }
	});
}

/**
 * Items for the commission calculator: their category (rates may be by category), list price,
 * base unit, and — for someone who may see profit — what one costs.
 */
export async function calculatorItems(orgId: number, withCost: boolean, reader: Reader = db) {
	const rows = await reader
		.select({
			value: item.id,
			name: sql<string>`IF(${item.variantLabel} IS NULL, ${item.name}, CONCAT(${item.name}, ' (', ${item.variantLabel}, ')'))`,
			description: item.sku,
			image: item.image,
			categoryId: item.categoryId,
			price: item.salePrice,
			cost: item.avgCost,
			unit: sql<string>`(SELECT u.symbol FROM uom u WHERE u.id = ${item.baseUomId})`
		})
		.from(item)
		.where(
			and(
				eq(item.orgId, orgId),
				eq(item.isActive, true),
				eq(item.sellable, true),
				isNull(item.deletedAt)
			)
		)
		.orderBy(asc(item.name));
	return rows.map((r) => ({
		...r,
		description: r.description ?? undefined,
		price: r.price === null ? null : Number(r.price),
		cost: withCost ? Number(r.cost ?? 0) : null
	}));
}

/** The day a period filter starts and ends: this Ethiopian month to today unless asked. */
export function periodOf(params: URLSearchParams, today: string) {
	const valid = (d: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
	const from = valid(params.get('from')) ?? monthRange(taxMonthOf(today)).from;
	const to = valid(params.get('to')) ?? today;
	return from <= to ? { from, to } : { from: to, to: from };
}

/**
 * After a sale with a promo code: its owner hears of it — a member of staff in their
 * notifications, an outsider by text when the business says so. Never fails the sale.
 */
export async function tellCodeOwner(orgId: number, documentId: number, userId?: string | null) {
	try {
		const [row] = await db
			.select({
				number: stockDocument.number,
				type: stockDocument.type,
				code: promoCode.code,
				personId: salesPerson.id,
				personUser: salesPerson.userId,
				phone: salesPerson.phone
			})
			.from(stockDocument)
			.innerJoin(promoCode, eq(promoCode.id, stockDocument.promoCodeId))
			.innerJoin(salesPerson, eq(salesPerson.id, promoCode.salesPersonId))
			.where(and(eq(stockDocument.id, documentId), eq(stockDocument.orgId, orgId)));
		if (!row || row.type !== 'issue') return;
		const [sale] = await db
			.select({ amount: sql<number>`SUM(${lineNetSql})` })
			.from(stockDocumentLine)
			.innerJoin(stockDocument, eq(stockDocument.id, stockDocumentLine.documentId))
			.where(
				and(eq(stockDocumentLine.documentId, documentId), isNull(stockDocumentLine.deletedAt))
			);
		const [earned] = await db
			.select({ amount: sql<number>`SUM(${commissionEntry.amount})` })
			.from(commissionEntry)
			.where(
				and(
					eq(commissionEntry.documentId, documentId),
					eq(commissionEntry.salesPersonId, row.personId)
				)
			);
		const amount = cents(Number(sale?.amount ?? 0));
		if (row.personUser) {
			await notify(
				db,
				orgId,
				[row.personUser],
				{
					kind: 'commission.code_used',
					params: { code: row.code, sale: row.number ?? '', amount },
					href: '/dashboard/my-sales'
				},
				userId
			);
			return;
		}
		const settings = await settingsOf(orgId, db);
		if (!settings.textOnUse || !row.phone) return;
		await sendSms(orgId, {
			to: row.phone,
			text: m.commission_sms_code_used({
				code: row.code,
				amount: formatETB(amount),
				earned: formatETB(cents(Number(earned?.amount ?? 0)))
			}),
			kind: 'commission',
			userId
		});
	} catch (err) {
		console.error('[commission] could not tell the code owner:', err);
	}
}

/** A customer's referrer record — their codes and what they earned — or null when they are none. */
export async function referrerOf(orgId: number, customerId: number, reader: Reader = db) {
	const [row] = await reader
		.select({ id: salesPerson.id, isActive: salesPerson.isActive })
		.from(salesPerson)
		.where(
			and(
				eq(salesPerson.orgId, orgId),
				eq(salesPerson.customerId, customerId),
				isNull(salesPerson.deletedAt)
			)
		);
	if (!row) return null;
	const [codes, earned] = await Promise.all([
		reader
			.select({ code: promoCode.code, discountPercent: promoCode.discountPercent })
			.from(promoCode)
			.where(
				and(
					eq(promoCode.salesPersonId, row.id),
					eq(promoCode.isActive, true),
					isNull(promoCode.deletedAt)
				)
			),
		reader
			.select({
				total: sql<number>`COALESCE(SUM(${commissionEntry.amount}), 0)`,
				owed: sql<number>`COALESCE(SUM(CASE WHEN ${commissionEntry.payoutId} IS NULL THEN ${commissionEntry.amount} ELSE 0 END), 0)`,
				sales: sql<number>`COUNT(DISTINCT CASE WHEN ${commissionEntry.kind} = 'sale' THEN ${commissionEntry.documentId} END)`
			})
			.from(commissionEntry)
			.where(eq(commissionEntry.salesPersonId, row.id))
	]);
	return {
		id: row.id,
		isActive: row.isActive,
		codes,
		earned: cents(Number(earned[0]?.total ?? 0)),
		owed: cents(Number(earned[0]?.owed ?? 0)),
		sales: Number(earned[0]?.sales ?? 0)
	};
}
