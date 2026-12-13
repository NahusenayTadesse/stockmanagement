/**
 * Staff paid back. An expense a staff member paid out of their own pocket — a taxi, a spare part
 * bought on the way in — is recorded with `paidByUserId` and no payment method: it costs the
 * business (it is in the profit), but none of the business's cash moved, and the business owes
 * it to them. Paying them back is one payment (`purpose` reimbursement) out of a method,
 * covering the expenses ticked; each then points at it (`reimbursementId`). Voiding the payment
 * puts them back on the owed list.
 */
import { and, asc, eq, inArray, isNotNull, isNull, ne } from 'drizzle-orm';
import { recordAudit, type AuditRequest } from '@nahu/admin-kit/server/audit';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { db } from '$lib/server/db';
import type { Tx } from '$lib/server/stock/ledger';
import { checkTransaction } from '$lib/server/transactions';
import { categoryNameSql, staffMember } from '$lib/server/expenses';
import { expenseCategory, paymentMethod, transactions, user } from '$lib/server/db/schema';
import { nameOf, notify } from '$lib/server/notify';
import { cents } from '$lib/money';
import { m } from '$lib/paraglide/messages.js';

type Reader = Pick<typeof db, 'select'>;

/** Expenses staff paid themselves and were not yet paid back, oldest first. */
export async function owedToStaff(orgId: number, reader: Reader = db) {
	return reader
		.select({
			id: transactions.id,
			occurredOn: transactions.occurredOn,
			amount: transactions.amount,
			category: categoryNameSql(),
			party: transactions.party,
			description: transactions.description,
			paidById: transactions.paidByUserId,
			paidBy: user.name
		})
		.from(transactions)
		.innerJoin(user, eq(user.id, transactions.paidByUserId))
		.leftJoin(expenseCategory, eq(expenseCategory.id, transactions.expenseCategoryId))
		.where(
			and(
				eq(transactions.orgId, orgId),
				isNotNull(transactions.paidByUserId),
				isNull(transactions.reimbursementId),
				ne(transactions.status, 'void'),
				isNull(transactions.deletedAt)
			)
		)
		.orderBy(asc(user.name), asc(transactions.occurredOn), asc(transactions.id));
}

/** The same, by person: what each is owed in all. */
export function byPerson(rows: Awaited<ReturnType<typeof owedToStaff>>) {
	const people = new Map<string, { userId: string; name: string; total: number; count: number }>();
	for (const r of rows) {
		const p = people.get(r.paidById!) ?? {
			userId: r.paidById!,
			name: r.paidBy,
			total: 0,
			count: 0
		};
		p.total = cents(p.total + r.amount);
		p.count += 1;
		people.set(r.paidById!, p);
	}
	return [...people.values()].sort((a, b) => b.total - a.total);
}

/** Payments that paid staff back, newest first. */
export async function reimbursementPayments(orgId: number, reader: Reader = db) {
	return reader
		.select({
			id: transactions.id,
			occurredOn: transactions.occurredOn,
			amount: transactions.amount,
			party: transactions.party,
			method: paymentMethod.name,
			status: transactions.status
		})
		.from(transactions)
		.leftJoin(paymentMethod, eq(paymentMethod.id, transactions.paymentMethodId))
		.where(
			and(
				eq(transactions.orgId, orgId),
				eq(transactions.purpose, 'reimbursement'),
				isNull(transactions.deletedAt)
			)
		)
		.orderBy(asc(transactions.status), asc(transactions.occurredOn))
		.limit(200);
}

/** The staff of the business, to say who paid. */
export async function staffOptions(orgId: number, reader: Reader = db) {
	const rows = await reader
		.select({ value: user.id, name: user.name })
		.from(user)
		.where(and(eq(user.orgId, orgId), eq(user.isActive, true), isNull(user.deletedAt)))
		.orderBy(asc(user.name));
	return rows;
}

/**
 * Pays `userId` back for the ticked expenses, as one payment of their total out of `methodId`.
 * Expenses already paid back, voided, someone else's, or not this business's are refused.
 */
export async function reimburse(
	tx: Tx,
	event: AuditRequest,
	orgId: number,
	input: {
		userId: string;
		ids: number[];
		methodId: number;
		occurredOn: string;
		reference: string;
	}
) {
	if (!input.ids.length) throw new WriteRefused(null, m.reimburse_pick_rows());
	const person = await staffMember(tx, orgId, input.userId);
	const rows = await tx
		.select()
		.from(transactions)
		.where(and(eq(transactions.orgId, orgId), inArray(transactions.id, input.ids)))
		.for('update');
	const owed = rows.filter(
		(r) =>
			r.paidByUserId === input.userId &&
			r.reimbursementId === null &&
			r.status !== 'void' &&
			!r.deletedAt
	);
	if (owed.length !== input.ids.length) throw new WriteRefused(null, m.tax_rows_changed());
	const amount = cents(owed.reduce((s, r) => s + r.amount, 0));

	const checked = await checkTransaction(
		{
			direction: 'out',
			amount,
			occurredOn: input.occurredOn,
			paymentMethodId: input.methodId,
			purpose: 'reimbursement',
			reference: input.reference,
			description: m.reimburse_description({ count: owed.length }),
			party: person.name
		},
		orgId,
		undefined,
		tx
	);
	if (!checked.paymentMethodId) throw new WriteRefused('methodId', m.sales_err_choose_method());
	const values = {
		...checked,
		purpose: 'reimbursement' as const,
		orgId,
		createdBy: event.locals.user?.id ?? null
	};
	const [row] = await tx.insert(transactions).values(values).$returningId();
	await recordAudit(tx, event, {
		table: 'transactions',
		recordId: row.id,
		action: 'create',
		after: values
	});
	await tx
		.update(transactions)
		.set({ reimbursementId: row.id })
		.where(inArray(transactions.id, input.ids));
	for (const r of owed) {
		await recordAudit(tx, event, {
			table: 'transactions',
			recordId: r.id,
			action: 'update',
			before: r,
			after: { reimbursementId: row.id }
		});
	}

	const [method] = await tx
		.select({ name: paymentMethod.name })
		.from(paymentMethod)
		.where(eq(paymentMethod.id, checked.paymentMethodId));
	await notify(
		tx,
		orgId,
		[input.userId],
		{
			kind: 'reimbursement.paid',
			params: { amount, method: method?.name ?? '', by: await nameOf(tx, event.locals.user?.id) },
			href: null
		},
		event.locals.user?.id
	);
	return { id: row.id, amount, count: owed.length, name: person.name };
}

/** The expenses a voided reimbursement paid for are owed again. */
export async function releaseReimbursement(tx: Tx, event: AuditRequest, paymentId: number) {
	const rows = await tx
		.select({ id: transactions.id })
		.from(transactions)
		.where(eq(transactions.reimbursementId, paymentId));
	if (!rows.length) return 0;
	await tx
		.update(transactions)
		.set({ reimbursementId: null })
		.where(eq(transactions.reimbursementId, paymentId));
	for (const r of rows) {
		await recordAudit(tx, event, {
			table: 'transactions',
			recordId: r.id,
			action: 'update',
			before: { reimbursementId: paymentId },
			after: { reimbursementId: null }
		});
	}
	return rows.length;
}
