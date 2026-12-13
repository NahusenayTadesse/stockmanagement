import { beforeAll, describe, expect, it } from 'vitest';
import { eq } from 'drizzle-orm';
import { configureKit } from '@nahu/admin-kit/server/db';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { inRollback } from '@nahu/admin-kit/server/testing/rollback';

import { db } from '$lib/server/db';
import { auditLog, organization, paymentMethod } from '$lib/server/db/schema';
import { createOrganization } from '$lib/server/seedPermissions';
import { checkTransaction } from '$lib/server/transactions';
import { closableMonths, closedReason, setClosedUntil } from './books';

/** Closing the books: what can be closed, and that a closed month refuses writes. Rolled back. */

beforeAll(() => configureKit({ db, auditLog }));

const event = { locals: { user: null }, getClientAddress: () => '' };

describe('closable months', () => {
	it('are the Ethiopian months that have ended, newest first', () => {
		// 13 December 2026 is 4 Tahsas 2019: Hidar ended on the 9th.
		const months = closableMonths('2026-12-13', 3);
		expect(months.map((mo) => mo.value)).toEqual(['2026-12-09', '2026-11-09', '2026-10-10']);
		expect(months[0].name).toContain('2019');
	});
});

describe('a closed month', () => {
	it('refuses money dated in it, and takes money after it', async () => {
		const result = await inRollback(async (tx) => {
			const { orgId } = await createOrganization(tx, { name: 'Closed books shop' });
			const [method] = await tx
				.select()
				.from(paymentMethod)
				.where(eq(paymentMethod.orgId, orgId))
				.limit(1);
			await setClosedUntil(tx, event, { orgId, until: '2026-11-30', today: '2026-12-13' });
			const values = (occurredOn: string) => ({
				direction: 'in',
				amount: 100,
				occurredOn,
				paymentMethodId: method.id,
				purpose: 'other'
			});
			const refused = await checkTransaction(values('2026-11-30'), orgId, undefined, tx).catch(
				(e) => e
			);
			const open = await checkTransaction(values('2026-12-01'), orgId, undefined, tx);
			const [org] = await tx
				.select({ until: organization.booksClosedUntil })
				.from(organization)
				.where(eq(organization.id, orgId));
			return {
				refused,
				open,
				until: org.until,
				reasonBefore: await closedReason(orgId, '2026-11-01', tx),
				reasonAfter: await closedReason(orgId, '2026-12-01', tx)
			};
		});
		expect(result.refused).toBeInstanceOf(WriteRefused);
		expect((result.refused as WriteRefused).field).toBe('occurredOn');
		expect(result.open.occurredOn).toBe('2026-12-01');
		expect(result.until).toBe('2026-11-30');
		expect(result.reasonBefore).toContain('closed');
		expect(result.reasonAfter).toBeNull();
	});

	it('cannot be today or later, and reopening clears it', async () => {
		const result = await inRollback(async (tx) => {
			const { orgId } = await createOrganization(tx, { name: 'Reopen shop' });
			const today = await setClosedUntil(tx, event, {
				orgId,
				until: '2026-12-13',
				today: '2026-12-13'
			}).catch((e) => e);
			await setClosedUntil(tx, event, { orgId, until: '2026-11-30', today: '2026-12-13' });
			const was = await setClosedUntil(tx, event, { orgId, until: null, today: '2026-12-13' });
			return { today, was, reason: await closedReason(orgId, '2026-11-01', tx) };
		});
		expect(result.today).toBeInstanceOf(WriteRefused);
		expect(result.was).toBe('2026-11-30');
		expect(result.reason).toBeNull();
	});
});
