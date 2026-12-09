import { beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { configureKit } from '@nahu/admin-kit/server/db';
import { inRollback } from '@nahu/admin-kit/server/testing/rollback';

import { db } from '$lib/server/db';
import { item, organization, supplier, uom } from '$lib/server/db/schema';
import { createOrganization } from '$lib/server/seedPermissions';
import { FEATURES } from '$lib/features';
import { orgFeatures } from './features';
import { applyFeatureOptions, FEATURE_OPTIONS, featureImpact } from './featureImpact';
import { keepHiddenFields } from './items';

beforeAll(() => configureKit({ db }));

describe('features of a business', () => {
	it('are all on for a business that never chose, and follow what they need', async () => {
		const r = await inRollback(async (tx) => {
			const { orgId } = await createOrganization(tx, { name: 'Feature test' });
			const before = await orgFeatures(orgId, tx);
			await tx
				.update(organization)
				.set({ features: { sales: false } })
				.where(eq(organization.id, orgId));
			return { before, after: await orgFeatures(orgId, tx) };
		});
		expect(r.before).toEqual(FEATURES.map((f) => f.id));
		// Everything built on selling goes with it.
		for (const id of ['sales', 'customers', 'credit', 'pos', 'shifts', 'quotes', 'fiscal']) {
			expect(r.after).not.toContain(id);
		}
		expect(r.after).toContain('purchasing');
	});

	it('says what turning lots off leaves behind, and stops tracking when asked', async () => {
		const r = await inRollback(async (tx) => {
			const { orgId } = await createOrganization(tx, { name: 'Lots test' });
			const [pcs] = await tx
				.select()
				.from(uom)
				.where(and(eq(uom.orgId, orgId), eq(uom.name, 'Piece')));
			const [sup] = await tx
				.insert(supplier)
				.values({ orgId, name: 'S', phone: '0911000000' })
				.$returningId();
			await tx.insert(item).values({
				orgId,
				sku: 'MED',
				name: 'Medicine',
				baseUomId: pcs.id,
				supplierId: sup.id,
				trackLots: true,
				trackExpiry: true
			});
			const impact = await featureImpact(orgId, tx);
			await applyFeatureOptions(tx, orgId, ['lots'], { [FEATURE_OPTIONS.stopLots]: true });
			const [after] = await tx.select().from(item).where(eq(item.orgId, orgId));
			return { impact, after };
		});
		expect(r.impact.lots?.options?.[0]?.name).toBe(FEATURE_OPTIONS.stopLots);
		expect(r.after).toMatchObject({ trackLots: false, trackExpiry: false });
	});
});

describe('keepHiddenFields', () => {
	it("keeps an item's fields of features that are off as they were", () => {
		const before = { trackLots: true, trackExpiry: true, trackSerials: true, isKit: false };
		const posted = { trackLots: false, trackExpiry: false, trackSerials: false, isKit: false };
		expect(keepHiddenFields({ ...posted }, ['serials'], before)).toMatchObject({
			trackLots: true,
			trackExpiry: true,
			trackSerials: false
		});
		// A new item takes what the form gave.
		expect(keepHiddenFields({ ...posted }, [], undefined)).toEqual(posted);
	});
});
