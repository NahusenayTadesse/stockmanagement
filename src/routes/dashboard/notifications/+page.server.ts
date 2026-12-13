import { db } from '$lib/server/db';
import { markRead, notificationsFor } from '$lib/server/notify';
import { bulkDone, postedIds } from '$lib/server/bulk';
import { flashDone } from '$lib/server/actions';
import { m } from '$lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

/** Everything the viewer was told, newest first. Each person sees only their own. */
export const load: PageServerLoad = async ({ locals }) => {
	const rows = await notificationsFor(locals.user!.id);
	return { rows: rows.map((r) => ({ ...r, state: r.read ? 'read' : 'unread' })) };
};

export const actions: Actions = {
	/** The ticked ones marked read. */
	read: async (event) => {
		const ids = await postedIds(event.request);
		const count = await markRead(db, event.locals.user!.id, ids);
		return bulkDone(event, count, m.notify_marked({ count }));
	},

	/** Every unread one marked read: the bell's "Mark all read". */
	readAll: async (event) => {
		const count = await markRead(db, event.locals.user!.id);
		flashDone(event, m.notify_marked({ count }));
		return { done: true as const, count };
	}
};
