import { message, superValidate } from 'sveltekit-superforms';
import { zod4 } from 'sveltekit-superforms/adapters';
import { requirePermission } from '@nahu/admin-kit/server/permissions';
import { db } from '$lib/server/db';
import { orgIdOf } from '$lib/server/tenant';
import { branchScope } from '$lib/server/scope';
import { bulkDone, postedIds } from '$lib/server/bulk';
import { flashDone, refuseAction } from '$lib/server/actions';
import {
	REVIEW_TABS,
	rejectPayment,
	reviewRows,
	verifyPayments,
	waitingCount,
	type ReviewTab
} from '$lib/server/receiptReview';
import { rejectSchema } from '$lib/schemas/transactions';
import { m } from '$lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

/**
 * Check receipts: one payment at a time, its screenshot beside what to look for on it, and
 * Verify or Reject. For whoever holds `transactions.verify`; the route rule says so too.
 */
const PERMISSION = 'transactions.verify';

const tabOf = (url: URL): ReviewTab => {
	const asked = url.searchParams.get('show');
	return (REVIEW_TABS as readonly string[]).includes(asked ?? '')
		? (asked as ReviewTab)
		: 'waiting';
};

export const load: PageServerLoad = async ({ locals, url }) => {
	requirePermission(locals, PERMISSION);
	const orgId = orgIdOf(locals);
	const scope = await branchScope(locals);
	const tab = tabOf(url);
	const [rows, waiting, rejectForm] = await Promise.all([
		reviewRows(orgId, scope, tab, { id: locals.user?.id, isSuperAdmin: locals.isSuperAdmin }),
		waitingCount(orgId, scope),
		superValidate(zod4(rejectSchema), { errors: false })
	]);
	return { tab, rows, waiting, rejectForm, focus: Number(url.searchParams.get('id')) || null };
};

export const actions: Actions = {
	/** One payment from the review card, or the ticked ones from the list. */
	verify: async (event) => {
		requirePermission(event.locals, PERMISSION);
		const ids = await postedIds(event.request);
		const orgId = orgIdOf(event.locals);
		const scope = await branchScope(event.locals);
		const done = await db.transaction((tx) => verifyPayments(tx, event, { orgId, scope, ids }));
		if (ids.length === 1) {
			if (!done) return refuseAction(event, m.sales_review_cannot_decide());
			flashDone(event, m.sales_review_verified_one({ id: ids[0] }));
			return { done: true as const, count: done };
		}
		return bulkDone(event, done, m.sales_review_verified_many({ count: done }));
	},

	reject: async (event) => {
		requirePermission(event.locals, PERMISSION);
		const form = await superValidate(event.request, zod4(rejectSchema));
		if (!form.valid || !form.data.id)
			return message(form, { type: 'error', text: m.sales_say_why() }, { status: 400 });
		const orgId = orgIdOf(event.locals);
		const scope = await branchScope(event.locals);
		const rejected = await db.transaction((tx) =>
			rejectPayment(tx, event, { orgId, scope, id: form.data.id, reason: form.data.reason })
		);
		if (!rejected) {
			return message(
				form,
				{ type: 'error', text: m.sales_review_cannot_decide() },
				{ status: 409 }
			);
		}
		return message(form, {
			type: 'success',
			text: m.sales_review_rejected_one({ id: form.data.id })
		});
	}
};
