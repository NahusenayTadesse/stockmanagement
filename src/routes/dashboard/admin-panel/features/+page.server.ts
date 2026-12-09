import { hasPermission } from '@nahu/admin-kit/server/permissions';
import { setFlash } from 'sveltekit-flash-message/server';
import { orgIdOf } from '$lib/server/tenant';
import { featureImpact } from '$lib/server/featureImpact';
import { m } from '$lib/paraglide/messages.js';
import { saveFeatures } from './save.server';
import type { Actions, PageServerLoad } from './$types';

/** Settings → Features: what the business uses, as switches. */
export const load: PageServerLoad = async ({ locals }) => ({
	features: locals.features ?? [],
	impact: await featureImpact(orgIdOf(locals)),
	canManage: hasPermission(locals, 'features.manage')
});

export const actions: Actions = {
	features: async (event) => {
		await saveFeatures(event, await event.request.formData());
		setFlash({ type: 'success', message: m.features_saved() }, event.cookies);
		return { saved: true };
	}
};
