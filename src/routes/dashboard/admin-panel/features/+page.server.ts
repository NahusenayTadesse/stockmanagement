import { eq } from 'drizzle-orm';
import { hasPermission, requirePermission } from '@nahu/admin-kit/server/permissions';
import { setFlash } from 'sveltekit-flash-message/server';
import { orgIdOf } from '$lib/server/tenant';
import { featureImpact } from '$lib/server/featureImpact';
import { unitOptions } from '$lib/server/options';
import { db } from '$lib/server/db';
import { uom } from '$lib/server/db/schema';
import { m } from '$lib/paraglide/messages.js';
import { saveFeatures } from './save.server';
import { currentOrganization, updateOrganization } from '../organization.server';
import type { Actions, PageServerLoad } from './$types';

/** Settings → Features: what the business uses, as switches, and what a new item starts with. */
export const load: PageServerLoad = async ({ locals }) => {
	const orgId = orgIdOf(locals);
	const [impact, units, org] = await Promise.all([
		featureImpact(orgId),
		unitOptions(orgId),
		currentOrganization(orgId)
	]);
	return {
		features: locals.features ?? [],
		impact,
		canManage: hasPermission(locals, 'features.manage'),
		units,
		itemDefaults: org.itemDefaults ?? {}
	};
};

export const actions: Actions = {
	features: async (event) => {
		await saveFeatures(event, await event.request.formData());
		setFlash({ type: 'success', message: m.features_saved() }, event.cookies);
		return { saved: true };
	},

	/** What a new item starts with: its unit, and the tracking ticked on it already. */
	itemDefaults: async (event) => {
		requirePermission(event.locals, 'features.manage');
		const orgId = orgIdOf(event.locals);
		const data = await event.request.formData();
		const unitId = Number(data.get('baseUomId')) || 0;
		const [unit] = unitId
			? await db.select({ orgId: uom.orgId }).from(uom).where(eq(uom.id, unitId))
			: [];
		const before = await currentOrganization(orgId);
		await updateOrganization(event, before, {
			itemDefaults: {
				// 0, or a unit of another business: the usual unit, worked out from the items.
				...(unit?.orgId === orgId ? { baseUomId: unitId } : {}),
				trackSerials: data.has('trackSerials'),
				trackExpiry: data.has('trackExpiry')
			}
		});
		setFlash({ type: 'success', message: m.features_item_defaults_saved() }, event.cookies);
		return { saved: true };
	}
};
