import { beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { configureKit } from '@nahu/admin-kit/server/db';
import { inRollback, type TestTx } from '@nahu/admin-kit/server/testing/rollback';

import { db } from '$lib/server/db';
import {
	auditLog,
	branch,
	notification,
	permissions,
	roles,
	specialPermissions,
	user,
	userBranch
} from '$lib/server/db/schema';
import { createOrganization } from '$lib/server/seedPermissions';
import {
	holdersOf,
	markRead,
	notificationsFor,
	notify,
	notifyHolders,
	unreadCount
} from './notify';

/** Who is told what: holders of a permission, branch by branch, never the one who did it. Rolled back. */

beforeAll(() => configureKit({ db, auditLog }));

async function business(tx: TestTx) {
	const { orgId, branchId } = await createOrganization(tx, { name: 'Notify shop' });
	const [other] = await tx
		.insert(branch)
		.values({ orgId, name: 'Piassa', code: 'PIA' })
		.$returningId();
	const roleId = async (name: string) =>
		(
			await tx
				.select({ id: roles.id })
				.from(roles)
				.where(and(eq(roles.orgId, orgId), eq(roles.name, name)))
		)[0].id;
	const person = async (
		name: string,
		role: string,
		extra: Partial<typeof user.$inferInsert> = {}
	) => {
		const id = `notify-${name}-${Math.random().toString(36).slice(2)}`;
		await tx.insert(user).values({
			id,
			name,
			email: `${id}@example.com`,
			emailVerified: true,
			orgId,
			roleId: await roleId(role),
			...extra
		});
		return id;
	};
	return {
		orgId,
		branchId,
		otherBranchId: other.id,
		owner: await person('owner', 'Owner'),
		manager: await person('manager', 'Manager'),
		cashier: await person('cashier', 'Cashier'),
		storekeeper: await person('storekeeper', 'Storekeeper'),
		gone: await person('gone', 'Manager', { isActive: false })
	};
}

async function grant(tx: TestTx, userId: string, names: string[]) {
	const rows = await tx.select().from(permissions);
	await tx
		.insert(specialPermissions)
		.values(
			rows.filter((p) => names.includes(p.name)).map((p) => ({ userId, permissionId: p.id }))
		);
}

describe('who holds a permission', () => {
	it('reads roles, lets special permissions replace them, and skips inactive people', async () => {
		const result = await inRollback(async (tx) => {
			const b = await business(tx);
			const before = await holdersOf(tx, b.orgId, 'approvals.decide');
			// The cashier is given it; the manager is given a short list without it.
			await grant(tx, b.cashier, ['approvals.decide']);
			await grant(tx, b.manager, ['items.view']);
			const after = await holdersOf(tx, b.orgId, 'approvals.decide');
			return { b, before, after };
		});
		const { b } = result;
		expect(result.before.sort()).toEqual([b.manager, b.owner].sort());
		expect(result.after.sort()).toEqual([b.cashier, b.owner].sort());
		expect(result.after).not.toContain(b.gone);
	});

	it('keeps to the people who work at a branch, when one is named', async () => {
		const result = await inRollback(async (tx) => {
			const b = await business(tx);
			// The storekeeper works at Piassa only; the manager sees every branch (branches.all).
			await tx
				.insert(userBranch)
				.values({ orgId: b.orgId, userId: b.storekeeper, branchId: b.otherBranchId });
			await tx
				.insert(userBranch)
				.values({ orgId: b.orgId, userId: b.manager, branchId: b.otherBranchId });
			return {
				b,
				main: await holdersOf(tx, b.orgId, 'stock.post', { branchId: b.branchId }),
				piassa: await holdersOf(tx, b.orgId, 'stock.post', { branchId: b.otherBranchId })
			};
		});
		const { b } = result;
		expect(result.main.sort()).toEqual([b.manager, b.owner].sort());
		expect(result.piassa.sort()).toEqual([b.manager, b.owner, b.storekeeper].sort());
	});
});

describe('telling people', () => {
	it('never tells the person who did it, once each, and reads in words', async () => {
		const result = await inRollback(async (tx) => {
			const b = await business(tx);
			const told = await notifyHolders(
				tx,
				b.orgId,
				'approvals.decide',
				{
					kind: 'approval.waiting',
					params: { subject: 'adjustment', ref: '#12', value: 5000, by: 'manager' },
					href: '/dashboard/approvals'
				},
				{ except: b.manager }
			);
			await notify(
				tx,
				b.orgId,
				[b.cashier, b.cashier, null],
				{
					kind: 'reimbursement.owed',
					params: { amount: 250, what: 'taxi', by: 'owner' },
					href: null
				},
				b.owner
			);
			const ownerList = await notificationsFor(b.owner, {}, tx);
			const managerUnread = await unreadCount(b.manager, tx);
			const cashierList = await notificationsFor(b.cashier, {}, tx);
			const marked = await markRead(tx, b.owner);
			return {
				told,
				ownerList,
				managerUnread,
				cashierList,
				marked,
				ownerUnread: await unreadCount(b.owner, tx)
			};
		});
		expect(result.told).toBe(1);
		expect(result.managerUnread).toBe(0);
		expect(result.ownerList).toHaveLength(1);
		expect(result.ownerList[0].title).toBe('Waiting for your approval: adjustment #12');
		expect(result.ownerList[0].body).toContain('ETB');
		expect(result.cashierList).toHaveLength(1);
		expect(result.cashierList[0].title).toContain('You are owed');
		expect(result.marked).toBe(1);
		expect(result.ownerUnread).toBe(0);
	});

	it('marks only the reader’s own notifications read', async () => {
		const result = await inRollback(async (tx) => {
			const b = await business(tx);
			await notify(tx, b.orgId, [b.owner, b.manager], {
				kind: 'transfer.sent',
				params: { number: 'MAIN-TRF-1', from: 'Main', to: 'Piassa', by: 'x' },
				href: '/dashboard/stock/documents/1'
			});
			const [ownerRow] = await tx
				.select({ id: notification.id })
				.from(notification)
				.where(eq(notification.userId, b.owner));
			// The manager tries to mark the owner's one.
			const stolen = await markRead(tx, b.manager, [ownerRow.id]);
			return { stolen, ownerUnread: await unreadCount(b.owner, tx) };
		});
		expect(result.stolen).toBe(0);
		expect(result.ownerUnread).toBe(1);
	});
});
