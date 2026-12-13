import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { configureKit } from '@nahu/admin-kit/server/db';
import { recordAudit } from '@nahu/admin-kit/server/audit';
import { formatETB } from '@nahu/admin-kit/global';
import { inRollback } from '@nahu/admin-kit/server/testing/rollback';

import { db } from '$lib/server/db';
import { auditLog, paymentMethod, transactions, user } from '$lib/server/db/schema';
import { createOrganization } from '$lib/server/seedPermissions';
import { historyOf } from './history';

/** A record's history in words: names for ids, birr for amounts, another business's left out. */

beforeAll(() => configureKit({ db, auditLog }));

describe('history', () => {
	it('reads the changes with names and amounts, newest first', async () => {
		const entries = await inRollback(async (tx) => {
			const { orgId, ownerRoleId } = await createOrganization(tx, { name: 'History shop' });
			const other = await createOrganization(tx, { name: 'Someone else' });
			const methods = await tx.select().from(paymentMethod).where(eq(paymentMethod.orgId, orgId));
			const person = async (org: number, role: number, name: string) => {
				const id = `hist-${name}-${Math.random().toString(36).slice(2)}`;
				await tx.insert(user).values({
					id,
					name,
					email: `${id}@example.com`,
					emailVerified: true,
					orgId: org,
					roleId: role
				});
				return id;
			};
			const meron = await person(orgId, ownerRoleId, 'Meron');
			const stranger = await person(other.orgId, other.ownerRoleId, 'Stranger');
			const [row] = await tx
				.insert(transactions)
				.values({ orgId, direction: 'in', amount: 100, occurredOn: '2026-12-01' })
				.$returningId();
			const as = (id: string) => ({ locals: { user: { id } }, getClientAddress: () => '' });
			await recordAudit(tx, as(meron), {
				table: 'transactions',
				recordId: row.id,
				action: 'create'
			});
			await recordAudit(tx, as(meron), {
				table: 'transactions',
				recordId: row.id,
				action: 'update',
				before: { amount: 100, paymentMethodId: methods[0].id },
				after: { amount: 120, paymentMethodId: methods[1].id }
			});
			// Another business's audit row on the same id must not show.
			await recordAudit(tx, as(stranger), {
				table: 'transactions',
				recordId: row.id,
				action: 'update',
				before: { amount: 1 },
				after: { amount: 2 }
			});
			return {
				list: await historyOf(orgId, 'transactions', row.id, tx),
				names: [methods[0].name, methods[1].name]
			};
		});
		const { list, names } = entries;
		expect(list).toHaveLength(2);
		expect(list.map((e) => e.who)).toEqual(['Meron', 'Meron']);
		const update = list.find((e) => e.action === 'update')!;
		expect(update.changes).toContainEqual({
			field: 'Amount',
			before: formatETB(100),
			after: formatETB(120)
		});
		expect(update.changes.map((c) => [c.before, c.after])).toContainEqual(names);
	});
});
