import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { configureKit } from '@nahu/admin-kit/server/db';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { inRollback, type TestTx } from '@nahu/admin-kit/server/testing/rollback';

import { db } from '$lib/server/db';
import {
	auditLog,
	expenseCategory,
	notification,
	paymentMethod,
	transactions,
	user
} from '$lib/server/db/schema';
import { createOrganization } from '$lib/server/seedPermissions';
import { expenseValues } from './expenses';
import { methodBalances } from './balances';
import { payMonthTax, payWithholding, taxMonthOf, withholdingOwed } from './taxOwed';
import { owedToStaff, reimburse } from './reimbursements';
import { afterVoid, voidBlocker } from './voids';

/** What is owed to the tax office and to staff, paying it, and undoing a payment. Rolled back. */

beforeAll(() => configureKit({ db, auditLog }));

async function business(tx: TestTx) {
	const { orgId, ownerRoleId } = await createOrganization(tx, { name: 'Owed shop' });
	const methods = await tx.select().from(paymentMethod).where(eq(paymentMethod.orgId, orgId));
	const person = async (name: string) => {
		const id = `owed-${name}-${Math.random().toString(36).slice(2)}`;
		await tx.insert(user).values({
			id,
			name,
			email: `${id}@example.com`,
			emailVerified: true,
			orgId,
			roleId: ownerRoleId
		});
		return id;
	};
	const [category] = await tx
		.insert(expenseCategory)
		.values({ orgId, name: 'Test taxi fares' })
		.$returningId();
	return {
		orgId,
		cash: methods.find((m) => m.kind === 'cash')!.id,
		owner: await person('owner'),
		dawit: await person('Dawit'),
		category: category.id
	};
}

const event = (userId: string) => ({
	locals: { user: { id: userId } },
	getClientAddress: () => ''
});

describe('withholding owed to the tax office', () => {
	it('is paid on as one payment, and voiding the payment puts it back', async () => {
		const result = await inRollback(async (tx) => {
			const b = await business(tx);
			const supplierPayment = async (withheld: number) =>
				(
					await tx
						.insert(transactions)
						.values({
							orgId: b.orgId,
							direction: 'out',
							amount: 9700,
							withheld,
							occurredOn: '2026-12-02',
							purpose: 'purchase',
							paymentMethodId: b.cash
						})
						.$returningId()
				)[0].id;
			const a = await supplierPayment(300);
			const c = await supplierPayment(150);
			const before = await withholdingOwed(b.orgId, tx);
			const paid = await payWithholding(tx, event(b.owner), b.orgId, {
				ids: [a, c],
				methodId: b.cash,
				occurredOn: '2026-12-10',
				reference: 'ERCA-1'
			});
			const after = await withholdingOwed(b.orgId, tx);
			const [row] = await tx.select().from(transactions).where(eq(transactions.id, a));
			const twice = await payWithholding(tx, event(b.owner), b.orgId, {
				ids: [a],
				methodId: b.cash,
				occurredOn: '2026-12-10',
				reference: ''
			}).catch((e) => e);
			const [payment] = await tx.select().from(transactions).where(eq(transactions.id, paid.id));
			await tx.update(transactions).set({ status: 'void' }).where(eq(transactions.id, paid.id));
			await afterVoid(tx, event(b.owner), payment, 'wrong month');
			return {
				before,
				paid,
				payment,
				blocked: voidBlocker(row),
				after,
				twice,
				released: await withholdingOwed(b.orgId, tx)
			};
		});
		expect(result.before.map((r) => r.withheld)).toEqual([300, 150]);
		expect(result.paid.amount).toBe(450);
		expect(result.payment.purpose).toBe('tax');
		expect(result.payment.taxKind).toBe('withholding');
		expect(result.payment.taxMonth).toBe(taxMonthOf('2026-12-02'));
		expect(result.after).toHaveLength(0);
		expect(result.blocked).toContain(`#${result.paid.id}`);
		expect(result.twice).toBeInstanceOf(WriteRefused);
		expect(result.released).toHaveLength(2);
	});

	it('names a VAT payment by its month', async () => {
		const payment = await inRollback(async (tx) => {
			const b = await business(tx);
			const id = await payMonthTax(tx, event(b.owner), b.orgId, {
				taxKind: 'vat',
				taxMonth: '2019-03',
				amount: 1234.5,
				methodId: b.cash,
				occurredOn: '2026-12-10',
				reference: ''
			});
			const [row] = await tx.select().from(transactions).where(eq(transactions.id, id));
			return row;
		});
		expect(payment.taxKind).toBe('vat');
		expect(payment.taxMonth).toBe('2019-03');
		expect(payment.amount).toBe(1234.5);
		expect(payment.direction).toBe('out');
	});
});

describe('staff paid back', () => {
	it('an expense from their own pocket moves no cash until they are paid back', async () => {
		const result = await inRollback(async (tx) => {
			const b = await business(tx);
			const values = await expenseValues(
				b.orgId,
				{
					amount: 250,
					expenseCategoryId: b.category,
					occurredOn: '2026-12-03',
					paymentMethodId: b.cash,
					party: 'Taxi',
					description: 'To the bank',
					reference: '',
					receiptNumber: '',
					branchId: 0,
					paidByUserId: b.dawit
				},
				undefined,
				tx
			);
			const [expense] = await tx
				.insert(transactions)
				.values({ ...values, orgId: b.orgId, createdBy: b.owner })
				.$returningId();
			const owed = await owedToStaff(b.orgId, tx);
			const cashBefore = (await methodBalances(b.orgId, '2026-12-31', tx)).find(
				(m) => m.id === b.cash
			)!.balance;
			const paid = await reimburse(tx, event(b.owner), b.orgId, {
				userId: b.dawit,
				ids: [expense.id],
				methodId: b.cash,
				occurredOn: '2026-12-05',
				reference: ''
			});
			const cashAfter = (await methodBalances(b.orgId, '2026-12-31', tx)).find(
				(m) => m.id === b.cash
			)!.balance;
			const told = await tx.select().from(notification).where(eq(notification.userId, b.dawit));
			return {
				values,
				owed,
				cashBefore,
				paid,
				cashAfter,
				told,
				owedAfter: await owedToStaff(b.orgId, tx)
			};
		});
		expect(result.values.paymentMethodId).toBeNull();
		expect(result.owed).toHaveLength(1);
		expect(result.owed[0].paidBy).toBe('Dawit');
		expect(result.cashBefore).toBe(0);
		expect(result.paid.amount).toBe(250);
		expect(result.cashAfter).toBe(-250);
		expect(result.owedAfter).toHaveLength(0);
		expect(result.told.map((n) => n.kind)).toContain('reimbursement.paid');
	});
});

describe('a likely duplicate expense', () => {
	it('is refused until it is confirmed as a different one', async () => {
		const result = await inRollback(async (tx) => {
			const b = await business(tx);
			const data = {
				amount: 1200,
				expenseCategoryId: b.category,
				occurredOn: '2026-12-03',
				paymentMethodId: b.cash,
				party: 'Ethio Telecom',
				description: '',
				reference: '',
				receiptNumber: 'FS-0042',
				branchId: 0
			};
			const first = await expenseValues(b.orgId, data, undefined, tx);
			await tx.insert(transactions).values({ ...first, orgId: b.orgId });
			// The same paper on another day, and the same amount on the same day.
			const samePaper = await expenseValues(
				b.orgId,
				{ ...data, occurredOn: '2026-12-09', amount: 900 },
				undefined,
				tx
			).catch((e) => e);
			const sameDay = await expenseValues(
				b.orgId,
				{ ...data, receiptNumber: '' },
				undefined,
				tx
			).catch((e) => e);
			const confirmed = await expenseValues(
				b.orgId,
				{ ...data, confirmDuplicate: true },
				undefined,
				tx
			);
			const different = await expenseValues(
				b.orgId,
				{ ...data, receiptNumber: 'FS-0043', amount: 1300 },
				undefined,
				tx
			);
			return { samePaper, sameDay, confirmed, different };
		});
		expect(result.samePaper).toBeInstanceOf(WriteRefused);
		expect((result.samePaper as WriteRefused).field).toBe('confirmDuplicate');
		expect(result.sameDay).toBeInstanceOf(WriteRefused);
		expect(result.confirmed.amount).toBe(1200);
		expect(result.different.amount).toBe(1300);
	});
});
