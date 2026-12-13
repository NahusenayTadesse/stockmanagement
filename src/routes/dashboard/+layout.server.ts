import { redirect } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { organization } from '$lib/server/db/schema';
import { notificationsFor, unreadCount } from '$lib/server/notify';

export const load = async ({ locals, url }) => {
	if (!locals.user || !locals.orgId) {
		redirect(302, `/login?redirectTo=${encodeURIComponent(url.pathname + url.search)}`);
	}

	const [[org], unread, latest] = await Promise.all([
		db
			.select({
				name: organization.name,
				logo: organization.logo
			})
			.from(organization)
			.where(eq(organization.id, locals.orgId)),
		unreadCount(locals.user.id),
		notificationsFor(locals.user.id, { limit: 6 })
	]);

	return {
		permList: locals.permList,
		isSuperAdmin: locals.isSuperAdmin,
		user: { id: locals.user.id, name: locals.user.name, email: locals.user.email },
		organization: org,
		// For the banner: a trial running out, a payment due. Set by the gate in `hooks.server.ts`.
		subscription: locals.subscription,
		siteAdmin: locals.siteAdmin,
		// What the business uses: closes the screens of the rest, and `kit.has` reads it.
		features: locals.features ?? [],
		// The bell in the top bar: how many are unread, and the latest few.
		notifications: { unread, latest }
	};
};
