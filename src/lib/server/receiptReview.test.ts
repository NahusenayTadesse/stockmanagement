import { beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { configureKit } from '@nahu/admin-kit/server/db';
import { inRollback, type TestTx } from '@nahu/admin-kit/server/testing/rollback';

import { db } from '$lib/server/db';
import {
	auditLog,
	paymentMethod,
	roles,
	transactionAttachment,
	transactions,
	user
} from '$lib/server/db/schema';
import { createOrganization } from '$lib/server/seedPermissions';
import { rejectPayment, reviewRows, verifyPayments } from './receiptReview';
import { postedReceipts } from './transactions';

/** Check receipts: the flags a reviewer sees, and who may verify or reject. Rolled back. */

beforeAll(() => configureKit({ db, auditLog }));

async function business(tx: TestTx) {
	const { orgId } = await createOrganization(tx, { name: 'Receipt check shop' });
	const methods = await tx.select().from(paymentMethod).where(eq(paymentMethod.orgId, orgId));
	const [role] = await tx.select().from(roles).where(eq(roles.orgId, orgId)).limit(1);
	const person = async (name: string) => {
		const id = `review-${name}-${Math.random().toString(36).slice(2)}`;
		await tx.insert(user).values({
			id,
			name,
			email: `${id}@example.com`,
			emailVerified: true,
			orgId,
			roleId: role.id
		});
		return id;
	};
	return {
		orgId,
		cash: methods.find((m) => m.kind === 'cash')!.id,
		telebirr: methods.find((m) => m.name === 'Telebirr')!.id,
		cashier: await person('cashier'),
		manager: await person('manager')
	};
}

async function payment(
	tx: TestTx,
	orgId: number,
	values: Partial<typeof transactions.$inferInsert>,
	file?: string
) {
	const [row] = await tx
		.insert(transactions)
		.values({ orgId, direction: 'in', amount: 1500, occurredOn: '2026-12-01', ...values })
		.$returningId();
	if (file) {
		await tx.insert(transactionAttachment).values({
			orgId,
			transactionId: row.id,
			fileName: `${file}-${row.id}.png`,
			mimeType: 'image/png',
			fileHash: file.padEnd(64, '0')
		});
	}
	return row.id;
}

const as = (id: string, isSuperAdmin = false) => ({
	locals: { user: { id }, isSuperAdmin },
	getClientAddress: () => '127.0.0.1'
});

describe('reviewRows', () => {
	it('flags a screenshot sent before, a transfer with none, and the viewer’s own payments', () =>
		inRollback(async (tx) => {
			const b = await business(tx);
			const first = await payment(
				tx,
				b.orgId,
				{
					paymentMethodId: b.telebirr,
					createdBy: b.cashier,
					status: 'void',
					rejectedAt: new Date()
				},
				'aa'
			);
			const again = await payment(
				tx,
				b.orgId,
				{ paymentMethodId: b.telebirr, createdBy: b.cashier },
				'aa'
			);
			const bare = await payment(tx, b.orgId, {
				paymentMethodId: b.telebirr,
				createdBy: b.manager
			});
			const cash = await payment(tx, b.orgId, { paymentMethodId: b.cash, createdBy: b.cashier });

			const rows = await reviewRows(
				b.orgId,
				null,
				'waiting',
				{ id: b.manager, isSuperAdmin: false },
				tx
			);
			const byId = new Map(rows.map((r) => [r.id, r]));
			expect(byId.has(first)).toBe(false);
			expect(byId.get(again)!.flags.sameFile).toBe(true);
			expect(byId.get(again)!.sameFileAs).toEqual([
				expect.objectContaining({ transactionId: first, rejected: true })
			]);
			expect(byId.get(bare)!.flags.noFile).toBe(true);
			expect(byId.get(cash)!.flags.noFile).toBe(false);
			// The manager recorded `bare`: someone else checks it.
			expect(byId.get(bare)!.canDecide).toBe(false);
			expect(byId.get(again)!.canDecide).toBe(true);

			const rejected = await reviewRows(
				b.orgId,
				null,
				'rejected',
				{ id: b.manager, isSuperAdmin: false },
				tx
			);
			expect(rejected.map((r) => r.id)).toEqual([first]);
		}));
});

describe('deciding', () => {
	it('verifies someone else’s payments only, unless the viewer holds everything', () =>
		inRollback(async (tx) => {
			const b = await business(tx);
			const theirs = await payment(tx, b.orgId, { createdBy: b.cashier });
			const mine = await payment(tx, b.orgId, { createdBy: b.manager });

			const done = await verifyPayments(tx, as(b.manager), {
				orgId: b.orgId,
				scope: null,
				ids: [theirs, mine]
			});
			expect(done).toBe(1);
			const status = async (id: number) =>
				(await tx.select().from(transactions).where(eq(transactions.id, id)))[0];
			expect((await status(theirs)).status).toBe('verified');
			expect((await status(theirs)).verifiedBy).toBe(b.manager);
			expect((await status(mine)).status).toBe('recorded');

			// Verified already: nothing to do the second time.
			expect(
				await verifyPayments(tx, as(b.manager), { orgId: b.orgId, scope: null, ids: [theirs] })
			).toBe(0);
			// The owner may verify their own.
			expect(
				await verifyPayments(tx, as(b.manager, true), { orgId: b.orgId, scope: null, ids: [mine] })
			).toBe(1);
		}));

	it('rejects by voiding the payment with the reason, once', () =>
		inRollback(async (tx) => {
			const b = await business(tx);
			const id = await payment(tx, b.orgId, { createdBy: b.cashier });
			const input = { orgId: b.orgId, scope: null, id, reason: 'Not on the statement' };

			expect(await rejectPayment(tx, as(b.manager), input)).toBe(true);
			const [row] = await tx
				.select()
				.from(transactions)
				.where(and(eq(transactions.id, id), eq(transactions.orgId, b.orgId)));
			expect(row.status).toBe('void');
			expect(row.rejectedBy).toBe(b.manager);
			expect(row.rejectedAt).not.toBeNull();
			expect(row.voidReason).toContain('Not on the statement');

			expect(await rejectPayment(tx, as(b.manager), input)).toBe(false);
		}));

	it('does not let the recorder reject their own payment', () =>
		inRollback(async (tx) => {
			const b = await business(tx);
			const id = await payment(tx, b.orgId, { createdBy: b.cashier });
			expect(
				await rejectPayment(tx, as(b.cashier), { orgId: b.orgId, scope: null, id, reason: 'Oops' })
			).toBe(false);
		}));
});

describe('postedReceipts', () => {
	const png = (name: string) => new File([new Uint8Array([1, 2, 3])], name, { type: 'image/png' });

	it('reads each payment line’s receipt and skips empty inputs', () => {
		const data = new FormData();
		data.set('receipt_0', png('a.png'));
		data.set('receipt_1', new File([], '', { type: 'application/octet-stream' }));
		data.set('receipt_2', png('c.png'));
		data.set('payload', '{}');
		const files = postedReceipts(data);
		expect(typeof files).not.toBe('string');
		expect([...(files as Map<number, File>).keys()]).toEqual([0, 2]);
	});

	it('refuses a file that is not a picture or a PDF', () => {
		const data = new FormData();
		data.set('receipt_0', new File(['x'], 'notes.txt', { type: 'text/plain' }));
		expect(typeof postedReceipts(data)).toBe('string');
	});
});
