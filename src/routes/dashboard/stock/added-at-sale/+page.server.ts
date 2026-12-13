import { hasPermission, requirePermission } from '@nahu/admin-kit/server/permissions';
import { db } from '$lib/server/db';
import { orgIdOf } from '$lib/server/tenant';
import { branchScope, inScope } from '$lib/server/scope';
import { addedAtSaleList, markAddedAtSaleChecked } from '$lib/server/addedAtSale';
import { bulkDone, postedIds } from '$lib/server/bulk';
import { attempt } from '$lib/server/actions';
import { m } from '$lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

/**
 * Stock added at a sale: what sellers sold though the system showed too few, and so brought in
 * on the spot. Someone who may post adjustments looks each one over — a delivery nobody entered,
 * a miscount, or something to ask about.
 */
export const load: PageServerLoad = async ({ locals }) => {
	const orgId = orgIdOf(locals);
	const scope = await branchScope(locals);
	const rows = (await addedAtSaleList(orgId)).filter((r) => inScope(scope, r.branchId));
	return {
		rows: rows.map((r) => ({ ...r, state: r.checkedAt ? 'checked' : 'to_check' })),
		canCheck: hasPermission(locals, 'stock.post'),
		userId: locals.user?.id ?? null
	};
};

export const actions: Actions = {
	/** The ticked ones marked as looked over. The seller's own are left for someone else. */
	check: async (event) => {
		requirePermission(event.locals, 'stock.post');
		const orgId = orgIdOf(event.locals);
		const ids = await postedIds(event.request);
		const scope = await branchScope(event.locals);
		let count = 0;
		const answer = await attempt(event, async () => {
			count = await db.transaction((tx) =>
				markAddedAtSaleChecked(tx, {
					orgId,
					userId: event.locals.user!.id,
					ids,
					branches: scope
				})
			);
			return null;
		});
		if (!('done' in answer)) return answer;
		return bulkDone(event, count, m.stock_added_at_sale_checked({ count }));
	}
};
