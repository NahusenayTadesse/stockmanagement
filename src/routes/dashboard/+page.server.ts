import { fail } from '@sveltejs/kit';
import { redirect } from 'sveltekit-flash-message/server';
import { auth } from '$lib/server/auth';
import { orgIdOf } from '$lib/server/tenant';
import { hasPermission, requirePermission } from '@nahu/admin-kit/server/permissions';
import { gettingStarted, setGuideHidden } from '$lib/server/gettingStarted';
import { flashDone } from '$lib/server/actions';
import { appBadges, appTasks } from '$lib/server/appTasks';
import type { Actions, PageServerLoad } from './$types';
import { m } from '$lib/paraglide/messages.js';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { organization } from '$lib/server/db/schema';

/** Who sees the getting-started guide and may put it away: whoever runs the business. */
const GUIDE_PERMISSION = 'business.manage';

/**
 * The home page: a tile per app, with a count on the ones where something is late, short or
 * waiting on a decision, and that work listed underneath. The business's figures are on the
 * Reports app's overview (`/dashboard/overview`).
 */
export const load: PageServerLoad = async ({ locals }) => {
	const tasks = await appTasks(locals);
	// The getting-started guide, for whoever runs the business, until it is put away.
	const guide = hasPermission(locals, GUIDE_PERMISSION)
		? await gettingStarted(orgIdOf(locals))
		: null;
	// A business that has not chosen its features yet (it left the setup questions) is offered
	// them again, by whoever may choose.
	const [org] = hasPermission(locals, 'features.manage')
		? await db
				.select({ chosenAt: organization.featuresChosenAt })
				.from(organization)
				.where(eq(organization.id, orgIdOf(locals)))
		: [];
	return {
		setupPending: Boolean(org && !org.chosenAt),
		badges: appBadges(tasks),
		/*
		 * Only what is urgent: the rest is on each app's own page. Purchasing's "items to reorder"
		 * are the same items as Inventory's "at or below reorder level", so they are listed once.
		 */
		urgent: Object.entries(tasks)
			.flatMap(([app, list]) =>
				app === 'purchasing'
					? list.filter((task) => task.href !== '/dashboard/purchasing/reorder')
					: list
			)
			.filter((task) => task.tone === 'warning' || task.tone === 'danger'),
		guide
	};
};

export const actions: Actions = {
	/** Puts the getting-started guide away for the whole business. The help page brings it back. */
	hideGuide: async (event) => {
		requirePermission(event.locals, GUIDE_PERMISSION);
		await setGuideHidden(orgIdOf(event.locals), true);
		flashDone(event, m.help_guide_hidden());
		return { done: true as const };
	},

	logout: async (event) => {
		if (!event.locals.session) return fail(401);
		await auth.api.signOut({ headers: event.request.headers });
		redirect('/login', { type: 'success', message: m.admin_signed_out() }, event.cookies);
	}
};
