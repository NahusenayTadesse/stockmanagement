import { eq } from 'drizzle-orm';
import { redirect } from '@sveltejs/kit';
import { setFlash } from 'sveltekit-flash-message/server';
import { db } from '$lib/server/db';
import { organization } from '$lib/server/db/schema';
import { orgIdOf } from '$lib/server/tenant';
import { m } from '$lib/paraglide/messages.js';
import { saveFeatures } from '../admin-panel/features/save.server';
import type { Actions, PageServerLoad } from './$types';

/**
 * The setup questions: what a new business is asked first, and what anyone who may change the
 * features can take again from Settings → Features. The answers suggest features; the last step
 * shows them as switches to change before saving.
 */
export const load: PageServerLoad = async ({ locals }) => {
	const [org] = await db
		.select({ answers: organization.setupAnswers, chosenAt: organization.featuresChosenAt })
		.from(organization)
		.where(eq(organization.id, orgIdOf(locals)));
	return {
		features: locals.features ?? [],
		answers: org?.answers ?? {},
		firstTime: !org?.chosenAt
	};
};

export const actions: Actions = {
	setup: async (event) => {
		const data = await event.request.formData();
		const first = !(
			await db
				.select({ at: organization.featuresChosenAt })
				.from(organization)
				.where(eq(organization.id, orgIdOf(event.locals)))
		)[0]?.at;
		await saveFeatures(event, data);
		setFlash({ type: 'success', message: m.features_setup_done() }, event.cookies);
		// A new business goes on to the welcome tour; anyone else back to the features.
		redirect(303, first ? '/dashboard?tour=welcome' : '/dashboard/admin-panel/features');
	}
};
