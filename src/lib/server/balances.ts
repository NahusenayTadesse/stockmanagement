/**
 * What each payment method holds: the cash drawer, the CBE account, the Telebirr wallet, a petty
 * cash box. Never stored — always its opening balance plus money in less money out, counted from
 * its opening day — so it cannot drift from the transactions behind it.
 *
 * Only cash that moved counts: voided transactions are left out, and so is what a staff member
 * paid from their own pocket (`paidByUserId`), which moved none of the business's money until it
 * is paid back. Tax withheld (`withheld`) never left the business either: `amount` is the cash.
 *
 * Moving money between two methods — banking the day's takings, topping up petty cash — is a
 * transfer: two transactions, out of one and into the other, each pointing at its other half.
 */
import { and, asc, eq, gte, isNull, lt, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import { recordAudit, type AuditRequest } from '@nahu/admin-kit/server/audit';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { db } from '$lib/server/db';
import { paymentMethod, transactions, user } from '$lib/server/db/schema';
import type { Tx } from '$lib/server/stock/ledger';
import { checkTransaction } from '$lib/server/transactions';
import { cents } from '$lib/money';
import { m } from '$lib/paraglide/messages.js';

type Reader = Pick<typeof db, 'select'>;

/** The rows that are cash through a method: counted, not voided, not out of someone's pocket. */
function counted(...more: (SQL | undefined)[]) {
	return and(
		isNull(transactions.deletedAt),
		ne(transactions.status, 'void'),
		isNull(transactions.paidByUserId),
		// Before the method's opening day, its opening balance already says what it held.
		or(isNull(paymentMethod.openingDate), gte(transactions.occurredOn, paymentMethod.openingDate)),
		...more
	);
}

const sumIn = sql<string>`COALESCE(SUM(CASE WHEN ${transactions.direction} = 'in' THEN ${transactions.amount} END), 0)`;
const sumOut = sql<string>`COALESCE(SUM(CASE WHEN ${transactions.direction} = 'out' THEN ${transactions.amount} END), 0)`;

export type MethodBalance = Awaited<ReturnType<typeof methodBalances>>[number];

/** Every method the business has, with what it holds on `asOf` (today by default). */
export async function methodBalances(orgId: number, asOf: string, reader: Reader = db) {
	const [methods, sums] = await Promise.all([
		reader
			.select({
				id: paymentMethod.id,
				name: paymentMethod.name,
				kind: paymentMethod.kind,
				accountNumber: paymentMethod.accountNumber,
				isActive: paymentMethod.status,
				openingBalance: paymentMethod.openingBalance,
				openingDate: paymentMethod.openingDate
			})
			.from(paymentMethod)
			.where(and(eq(paymentMethod.orgId, orgId), isNull(paymentMethod.deletedAt)))
			.orderBy(asc(paymentMethod.name)),
		reader
			.select({
				methodId: transactions.paymentMethodId,
				moneyIn: sumIn,
				moneyOut: sumOut,
				unverified: sql<string>`COALESCE(SUM(${transactions.status} = 'recorded'), 0)`,
				lastOn: sql<string | null>`MAX(${transactions.occurredOn})`
			})
			.from(transactions)
			.innerJoin(paymentMethod, eq(paymentMethod.id, transactions.paymentMethodId))
			.where(counted(eq(transactions.orgId, orgId), lte(transactions.occurredOn, asOf)))
			.groupBy(transactions.paymentMethodId)
	]);
	const byMethod = new Map(sums.map((s) => [s.methodId, s]));
	return methods.map((method) => {
		const s = byMethod.get(method.id);
		const moneyIn = Number(s?.moneyIn ?? 0);
		const moneyOut = Number(s?.moneyOut ?? 0);
		return {
			...method,
			moneyIn: cents(moneyIn),
			moneyOut: cents(moneyOut),
			balance: cents(method.openingBalance + moneyIn - moneyOut),
			unverified: Number(s?.unverified ?? 0),
			lastOn: s?.lastOn ?? null
		};
	});
}

/** One method, this business's, or a refusal naming `field`. */
async function orgMethod(reader: Reader, orgId: number, id: number, field: string) {
	const [method] = await reader
		.select()
		.from(paymentMethod)
		.where(
			and(eq(paymentMethod.id, id), eq(paymentMethod.orgId, orgId), isNull(paymentMethod.deletedAt))
		);
	if (!method) throw new WriteRefused(field, m.sales_err_choose_method());
	return method;
}

/** The method's own page, or null when it is not this business's. */
export async function findMethod(orgId: number, id: number, reader: Reader = db) {
	const [method] = await reader
		.select()
		.from(paymentMethod)
		.where(
			and(eq(paymentMethod.id, id), eq(paymentMethod.orgId, orgId), isNull(paymentMethod.deletedAt))
		);
	return method ?? null;
}

const partner = alias(transactions, 'partner');
const partnerMethod = alias(paymentMethod, 'partner_method');

/**
 * A method's book from `from` to `to`: what it held before (`broughtForward`), each movement with
 * the balance after it, and what it held at the end. Voided rows are listed, struck through, and
 * move nothing.
 */
export async function methodLedger(
	orgId: number,
	methodId: number,
	period: { from: string; to: string },
	reader: Reader = db
) {
	const method = await findMethod(orgId, methodId, reader);
	if (!method) return null;
	// Nothing before the opening day counts: the opening balance stands for it.
	const from =
		method.openingDate && method.openingDate > period.from ? method.openingDate : period.from;

	const [before] = await reader
		.select({ moneyIn: sumIn, moneyOut: sumOut })
		.from(transactions)
		.innerJoin(paymentMethod, eq(paymentMethod.id, transactions.paymentMethodId))
		.where(
			counted(
				eq(transactions.orgId, orgId),
				eq(transactions.paymentMethodId, methodId),
				lt(transactions.occurredOn, from)
			)
		);
	const broughtForward = cents(
		method.openingBalance + Number(before.moneyIn) - Number(before.moneyOut)
	);

	const rows = await reader
		.select({
			id: transactions.id,
			occurredOn: transactions.occurredOn,
			direction: transactions.direction,
			amount: transactions.amount,
			purpose: transactions.purpose,
			party: transactions.party,
			description: transactions.description,
			reference: transactions.reference,
			status: transactions.status,
			voidReason: transactions.voidReason,
			recordedBy: user.name,
			/** The other method of a transfer. */
			otherMethod: partnerMethod.name
		})
		.from(transactions)
		.leftJoin(user, eq(user.id, transactions.createdBy))
		.leftJoin(partner, eq(partner.id, transactions.transferId))
		.leftJoin(partnerMethod, eq(partnerMethod.id, partner.paymentMethodId))
		.where(
			and(
				eq(transactions.orgId, orgId),
				eq(transactions.paymentMethodId, methodId),
				isNull(transactions.deletedAt),
				isNull(transactions.paidByUserId),
				gte(transactions.occurredOn, from),
				lte(transactions.occurredOn, period.to)
			)
		)
		.orderBy(asc(transactions.occurredOn), asc(transactions.id));

	let running = broughtForward;
	let moneyIn = 0;
	let moneyOut = 0;
	const lines = rows.map((r) => {
		const voided = r.status === 'void';
		if (!voided) {
			if (r.direction === 'in') moneyIn += r.amount;
			else moneyOut += r.amount;
			running = cents(running + (r.direction === 'in' ? r.amount : -r.amount));
		}
		return { ...r, voided, balance: running };
	});
	return {
		method,
		from,
		broughtForward,
		rows: lines,
		moneyIn: cents(moneyIn),
		moneyOut: cents(moneyOut),
		closing: running
	};
}

// ── Moving money ──────────────────────────────────────────────────────────────────────────────

export type MoveInput = {
	fromId: number;
	toId: number;
	amount: number;
	occurredOn: string;
	reference: string;
	description: string;
	branchId: number;
};

/**
 * Money moved from one of the business's methods to another: out of `fromId` and into `toId` on
 * the same day, as two transactions pointing at each other. Neither is income or an expense.
 */
export async function moveMoney(tx: Tx, event: AuditRequest, orgId: number, input: MoveInput) {
	if (input.fromId === input.toId) throw new WriteRefused('toId', m.balances_err_same());
	const [from, to] = await Promise.all([
		orgMethod(tx, orgId, input.fromId, 'fromId'),
		orgMethod(tx, orgId, input.toId, 'toId')
	]);
	// The out half goes through every check a transaction gets: the reference, the branch, the date.
	const checked = await checkTransaction(
		{
			direction: 'out',
			amount: input.amount,
			occurredOn: input.occurredOn,
			paymentMethodId: from.id,
			purpose: 'transfer',
			reference: input.reference,
			description: input.description,
			branchId: input.branchId,
			party: to.name
		},
		orgId,
		undefined,
		tx
	);
	const userId = event.locals.user?.id ?? null;
	const out = { ...checked, purpose: 'transfer' as const, orgId, createdBy: userId };
	const [outRow] = await tx.insert(transactions).values(out).$returningId();
	const incoming = {
		...out,
		direction: 'in' as const,
		paymentMethodId: to.id,
		party: from.name,
		transferId: outRow.id
	};
	const [inRow] = await tx.insert(transactions).values(incoming).$returningId();
	await tx.update(transactions).set({ transferId: inRow.id }).where(eq(transactions.id, outRow.id));
	await recordAudit(tx, event, {
		table: 'transactions',
		recordId: outRow.id,
		action: 'create',
		after: { ...out, transferId: inRow.id }
	});
	await recordAudit(tx, event, {
		table: 'transactions',
		recordId: inRow.id,
		action: 'create',
		after: incoming
	});
	return { outId: outRow.id, inId: inRow.id, from: from.name, to: to.name };
}

/**
 * The other half of a transfer goes when one half is voided: money cannot leave one method and
 * still arrive in the other. Does nothing for a transaction that is not a transfer.
 */
export async function voidTransferPartner(
	tx: Tx,
	event: AuditRequest,
	txn: { id: number; transferId: number | null },
	reason: string
) {
	if (!txn.transferId) return;
	const [other] = await tx
		.select()
		.from(transactions)
		.where(eq(transactions.id, txn.transferId))
		.for('update');
	if (!other || other.status === 'void') return;
	const after = {
		status: 'void' as const,
		voidReason: m.balances_partner_void({ id: txn.id, reason }).slice(0, 255),
		updatedBy: event.locals.user?.id ?? null
	};
	await tx.update(transactions).set(after).where(eq(transactions.id, other.id));
	await recordAudit(tx, event, {
		table: 'transactions',
		recordId: other.id,
		action: 'update',
		before: other,
		after
	});
}

/** Methods whose balance has gone below zero: money recorded leaving that was never recorded arriving. */
export function overdrawn(balances: MethodBalance[]) {
	return balances.filter((b) => b.isActive && b.balance < -0.004);
}
