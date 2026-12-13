import { requirePermission } from '@nahu/admin-kit/server/permissions';
import { localToday } from '@nahu/admin-kit/time';
import { db } from '$lib/server/db';
import { orgIdOf } from '$lib/server/tenant';
import { closableMonths, closedUntil, openWork, setClosedUntil } from '$lib/server/books';
import { attempt, refuseAction } from '$lib/server/actions';
import { ethiopianDay } from '$lib/format';
import { m } from '$lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

/** Months far enough back to reopen one closed long ago. */
const REACH = 36;

/**
 * Closing the books month by month, and reopening the last one closed. `?month=` picks the month
 * whose unfinished work is shown before closing it.
 */
export const load: PageServerLoad = async ({ locals, url }) => {
	const orgId = orgIdOf(locals);
	const today = localToday();
	const until = await closedUntil(orgId);
	// Only months after what is already closed can be closed now.
	const months = closableMonths(today, REACH).filter((mo) => !until || mo.value > until);
	const asked = url.searchParams.get('month');
	const selected = months.find((mo) => mo.value === asked) ?? months[0] ?? null;
	const lastClosed = until ? closableMonths(today, REACH).find((mo) => mo.value === until) : null;
	return {
		until,
		months: months.slice(0, 12),
		selected,
		work: selected ? await openWork(orgId, selected.value) : null,
		lastClosedName: lastClosed?.name ?? (until ? ethiopianDay(until) : null)
	};
};

export const actions: Actions = {
	/** Closes up to the end of the posted month. */
	close: async (event) => {
		requirePermission(event.locals, 'books.close');
		const orgId = orgIdOf(event.locals);
		const today = localToday();
		const posted = String((await event.request.formData()).get('until') ?? '');
		const month = closableMonths(today, REACH).find((mo) => mo.value === posted);
		if (!month) return refuseAction(event, m.books_err_today());
		return attempt(event, async () => {
			await db.transaction((tx) => setClosedUntil(tx, event, { orgId, until: month.value, today }));
			return m.books_closed_done({ date: ethiopianDay(month.value) });
		});
	},

	/** Reopens the last month closed: the books are then closed up to the month before it. */
	reopen: async (event) => {
		requirePermission(event.locals, 'books.close');
		const orgId = orgIdOf(event.locals);
		const today = localToday();
		const until = await closedUntil(orgId);
		if (!until) return refuseAction(event, m.books_state_open());
		const before = closableMonths(today, REACH).find((mo) => mo.value < until)?.value ?? null;
		return attempt(event, async () => {
			await db.transaction((tx) => setClosedUntil(tx, event, { orgId, until: before, today }));
			return before ? m.books_reopened({ date: ethiopianDay(before) }) : m.books_reopened_all();
		});
	}
};
