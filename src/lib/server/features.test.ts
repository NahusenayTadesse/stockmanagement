import { beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { configureKit } from '@nahu/admin-kit/server/db';
import { inRollback } from '@nahu/admin-kit/server/testing/rollback';

import { db } from '$lib/server/db';
import { item, organization, supplier, uom } from '$lib/server/db/schema';
import { createOrganization } from '$lib/server/seedPermissions';
import { suggestFeatures } from '@nahu/admin-kit/features';
import { FEATURES, QUESTIONS } from '$lib/features';
import { orgFeatures } from './features';
import {
	applyFeatureOptions,
	FEATURE_OPTIONS,
	featureImpact,
	itemDefaultsAfter
} from './featureImpact';
import { keepHiddenFields, nextItemCode } from './items';

beforeAll(() => configureKit({ db }));

describe('features of a business', () => {
	it('are on (all but the opt-in ones) for a business that never chose, and follow what they need', async () => {
		const r = await inRollback(async (tx) => {
			const { orgId } = await createOrganization(tx, { name: 'Feature test' });
			const before = await orgFeatures(orgId, tx);
			await tx
				.update(organization)
				.set({ features: { sales: false } })
				.where(eq(organization.id, orgId));
			return { before, after: await orgFeatures(orgId, tx) };
		});
		expect(r.before).toEqual(FEATURES.filter((f) => f.default !== false).map((f) => f.id));
		expect(r.before).not.toContain('commissions');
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

describe('item details', () => {
	it('keeps the fields of item-detail features that are off', () => {
		const before = { taxCode: 'exempt', totRate: 2, leasable: true, weightKg: 1.5, nameAm: 'ስልክ' };
		const posted = {
			taxCode: 'standard',
			totRate: null,
			leasable: false,
			weightKg: null,
			nameAm: ''
		};
		const on = FEATURES.map((f) => f.id).filter((id) => id !== 'itemTax' && id !== 'rentals');
		expect(keepHiddenFields({ ...posted }, on, before)).toEqual({
			taxCode: 'exempt',
			totRate: 2,
			leasable: true,
			weightKg: null,
			nameAm: ''
		});
	});

	it('numbers an item entered without a code after the highest given', async () => {
		const r = await inRollback(async (tx) => {
			const { orgId } = await createOrganization(tx, { name: 'Codes test' });
			const first = await nextItemCode(orgId, tx);
			const [pcs] = await tx.select().from(uom).where(eq(uom.orgId, orgId)).limit(1);
			for (const sku of ['ITM-0007', 'ITM-12', 'PHONE-99', 'ITM-X']) {
				await tx.insert(item).values({ orgId, sku, name: sku, baseUomId: pcs.id });
			}
			return { first, next: await nextItemCode(orgId, tx) };
		});
		expect(r).toEqual({ first: 'ITM-0001', next: 'ITM-0013' });
	});

	it('says how many items have something in the fields a feature hides', async () => {
		const r = await inRollback(async (tx) => {
			const { orgId } = await createOrganization(tx, { name: 'Marks test' });
			const [pcs] = await tx.select().from(uom).where(eq(uom.orgId, orgId)).limit(1);
			await tx.insert(item).values([
				{ orgId, sku: 'A', name: 'Drill for hire', baseUomId: pcs.id, leasable: true },
				{ orgId, sku: 'B', name: 'Bread', baseUomId: pcs.id, taxCode: 'exempt' },
				{ orgId, sku: 'C', name: 'Fitting', baseUomId: pcs.id, stockTracked: false }
			]);
			return featureImpact(orgId, tx);
		});
		expect(r.rentals?.warnings).toHaveLength(1);
		expect(r.itemTax?.warnings).toHaveLength(1);
		expect(r.services?.warnings).toHaveLength(1);
		expect(r.medicines?.warnings).toHaveLength(0);
		expect(r.serials?.whenOn?.options?.[0]?.name).toBe(FEATURE_OPTIONS.newSerials);
	});

	it('ticks tracking on new items when asked while turning it on, and from a preset', () => {
		expect(
			itemDefaultsAfter({ baseUomId: 3 }, ['serials'], { [FEATURE_OPTIONS.newSerials]: true })
		).toEqual({ baseUomId: 3, trackSerials: true });
		// Turning lots on without ticking the follow-up changes nothing.
		expect(itemDefaultsAfter(null, ['lots'], {})).toEqual({});
		expect(itemDefaultsAfter({}, [], {}, { trackExpiry: true })).toEqual({ trackExpiry: true });
	});
});

describe('setup presets', () => {
	const ids = new Set(FEATURES.map((f) => f.id));
	const kind = QUESTIONS.find((q) => q.id === 'kind')!;

	it('answer only questions that exist, with answers they offer', () => {
		for (const preset of kind.options) {
			for (const [question, answer] of Object.entries(preset.answers ?? {})) {
				const q = QUESTIONS.find((x) => x.id === question);
				expect(q, `${preset.value} answers ${question}`).toBeDefined();
				const values = q!.options.map((o) => o.value);
				for (const a of [answer].flat()) {
					expect(values, `${preset.value} → ${question}`).toContain(a);
				}
				expect(Array.isArray(answer), `${preset.value} → ${question}`).toBe(Boolean(q!.multiple));
			}
		}
	});

	it('ask about every feature somewhere', () => {
		const asked = new Set(QUESTIONS.flatMap((q) => q.options.flatMap((o) => o.features ?? [])));
		expect([...ids].filter((id) => !asked.has(id) && id !== 'sales')).toEqual([]);
	});

	it('suggest a phone shop only what a phone shop uses', () => {
		const phones = kind.options.find((o) => o.value === 'phones')!;
		const on = suggestFeatures(FEATURES, QUESTIONS, { kind: 'phones', ...phones.answers });
		for (const id of ['serials', 'warranty', 'services', 'customers', 'credit', 'reorder']) {
			expect(on).toContain(id);
		}
		for (const id of ['lots', 'medicines', 'storage', 'weights', 'rentals', 'itemTax', 'pos']) {
			expect(on).not.toContain(id);
		}
	});
});
