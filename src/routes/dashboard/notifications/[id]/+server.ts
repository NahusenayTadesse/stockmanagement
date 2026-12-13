import { error, redirect } from '@sveltejs/kit';
import { openNotification } from '$lib/server/notify';
import { m } from '$lib/paraglide/messages.js';
import type { RequestHandler } from './$types';

/** Opens a notification: marks it read, then goes to what it is about. Only its own reader's. */
export const GET: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) redirect(303, '/login');
	const href = await openNotification(locals.user.id, Number(params.id));
	if (!href) error(404, m.common_not_found());
	// Only ever a page of this app: a stored link is never followed off the site.
	redirect(303, href.startsWith('/dashboard') ? href : '/dashboard/notifications');
};
