import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { configureKit } from '@nahu/admin-kit/server/db';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { inRollback, type TestTx } from '@nahu/admin-kit/server/testing/rollback';

import { db } from '$lib/server/db';
import { auditLog, paymentMethod, transactions, user } from '$lib/server/db/schema';
import { createOrganization } from '$lib/server/seedPermissions';
import {
	methodBalances,
	methodLedger,
	moveMoney,
	overdrawn,
	voidTransferPartner
} from './balances';

/** What each method holds, its book, and money moved between methods. Rolled back. */

beforeAll(() => configureKit({ db, auditLog }));

async function business(tx: TestTx) {
	const { orgId, ownerRoleId } = await createOrganization(tx, { name: 'Balance shop' });
	const methods = await tx.select().from(paymentMethod).where(eq(paymentMethod.orgId, orgId));
	const id = `bal-${Math.random().toString(36).slice(2)}`;
	await tx.insert(user).values({
		id,
		name: 'Cashier',
		email: `${id}@example.com`,
		emailVerified: true,
		orgId,
		roleId: ownerRoleId
	});
	const cash = methods.find((m) => m.kind === 'cash')!.id;
	const bank = methods.find((m) => m.kind === 'bank')!.id;
	return { orgId, cash, bank, userId: id };
}

const event = (userId: string) => ({
	locals: { user: { id: userId } },
	getClientAddress: () => ''
});

async function money(
	tx: TestTx,
	orgId: number,
	values: Partial<typeof transactions.$inferInsert> & { amount: number }
) {
	const [row] = await tx
		.insert(transactions)
		.values({ orgId, direction: 'in', occurredOn: '2026-12-01', ...values })
		.$returningId();
	return row.id;
}

const of = (list: Awaited<ReturnType<typeof methodBalances>>, id: number) =>
	list.find((b) => b.id === id)!;

describe('balances', () => {
	it('start from the opening balance and count only cash that moved', async () => {
		const result = await inRollback(async (tx) => {
			const b = await business(tx);
			await tx
				.update(paymentMethod)
				.set({ openingBalance: 1000, openingDate: '2026-11-15' })
				.where(eq(paymentMethod.id, b.cash));
			// Before the opening day: the opening balance stands for it.
			await money(tx, b.orgId, { paymentMethodId: b.cash, amount: 999, occurredOn: '2026-11-01' });
			await money(tx, b.orgId, { paymentMethodId: b.cash, amount: 500 });
			await money(tx, b.orgId, { paymentMethodId: b.cash, amount: 200, direction: 'out' });
			// Voided, and paid from a staff member's pocket: neither moved our cash.
			await money(tx, b.orgId, { paymentMethodId: b.cash, amount: 70, status: 'void' });
			await money(tx, b.orgId, {
				paymentMethodId: b.cash,
				amount: 40,
				direction: 'out',
				paidByUserId: b.userId
			});
			// After the day asked about.
			await money(tx, b.orgId, { paymentMethodId: b.cash, amount: 5, occurredOn: '2026-12-20' });
			// The bank paid out more than it was ever given.
			await money(tx, b.orgId, { paymentMethodId: b.bank, amount: 300, direction: 'out' });
			const list = await methodBalances(b.orgId, '2026-12-10', tx);
			return { b, list };
		});
		const cash = of(result.list, result.b.cash);
		expect(cash.moneyIn).toBe(500);
		expect(cash.moneyOut).toBe(200);
		expect(cash.balance).toBe(1300);
		expect(cash.unverified).toBe(2);
		expect(of(result.list, result.b.bank).balance).toBe(-300);
		expect(overdrawn(result.list).map((x) => x.id)).toEqual([result.b.bank]);
	});

	it('book: brought forward, a running balance, voided rows moving nothing', async () => {
		const ledger = await inRollback(async (tx) => {
			const b = await business(tx);
			await tx
				.update(paymentMethod)
				.set({ openingBalance: 100 })
				.where(eq(paymentMethod.id, b.cash));
			await money(tx, b.orgId, { paymentMethodId: b.cash, amount: 50, occurredOn: '2026-11-20' });
			await money(tx, b.orgId, { paymentMethodId: b.cash, amount: 30, occurredOn: '2026-12-02' });
			await money(tx, b.orgId, {
				paymentMethodId: b.cash,
				amount: 1000,
				occurredOn: '2026-12-03',
				status: 'void'
			});
			await money(tx, b.orgId, {
				paymentMethodId: b.cash,
				amount: 20,
				occurredOn: '2026-12-04',
				direction: 'out'
			});
			return methodLedger(b.orgId, b.cash, { from: '2026-12-01', to: '2026-12-31' }, tx);
		});
		expect(ledger!.broughtForward).toBe(150);
		expect(ledger!.rows.map((r) => r.balance)).toEqual([180, 180, 160]);
		expect(ledger!.rows[1].voided).toBe(true);
		expect(ledger!.closing).toBe(160);
		expect(ledger!.moneyIn).toBe(30);
		expect(ledger!.moneyOut).toBe(20);
	});
});

describe('moving money', () => {
	it('is two linked rows, neither income nor expense, and voiding one voids both', async () => {
		const result = await inRollback(async (tx) => {
			const b = await business(tx);
			const moved = await moveMoney(tx, event(b.userId), b.orgId, {
				fromId: b.cash,
				toId: b.bank,
				amount: 2500,
				occurredOn: '2026-12-05',
				reference: 'DEP-001',
				description: 'Friday takings',
				branchId: 0
			});
			const rows = await tx.select().from(transactions).where(eq(transactions.orgId, b.orgId));
			const balances = await methodBalances(b.orgId, '2026-12-31', tx);
			const out = rows.find((r) => r.id === moved.outId)!;
			await tx.update(transactions).set({ status: 'void' }).where(eq(transactions.id, out.id));
			await voidTransferPartner(tx, event(b.userId), out, 'wrong amount');
			const [inAfter] = await tx.select().from(transactions).where(eq(transactions.id, moved.inId));
			return { b, moved, rows, balances, inAfter };
		});
		const { b, moved, rows } = result;
		const out = rows.find((r) => r.id === moved.outId)!;
		const into = rows.find((r) => r.id === moved.inId)!;
		expect(out.direction).toBe('out');
		expect(into.direction).toBe('in');
		expect(out.purpose).toBe('transfer');
		expect(into.purpose).toBe('transfer');
		expect(out.transferId).toBe(into.id);
		expect(into.transferId).toBe(out.id);
		expect(of(result.balances, b.cash).balance).toBe(-2500);
		expect(of(result.balances, b.bank).balance).toBe(2500);
		expect(result.inAfter.status).toBe('void');
		expect(result.inAfter.voidReason).toContain('wrong amount');
	});

	it('refuses the same method twice', async () => {
		const err = await inRollback(async (tx) => {
			const b = await business(tx);
			return moveMoney(tx, event(b.userId), b.orgId, {
				fromId: b.cash,
				toId: b.cash,
				amount: 10,
				occurredOn: '2026-12-05',
				reference: '',
				description: '',
				branchId: 0
			}).catch((e) => e);
		});
		expect(err).toBeInstanceOf(WriteRefused);
	});
});
