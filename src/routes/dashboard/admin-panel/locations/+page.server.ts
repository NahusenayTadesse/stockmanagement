import { and, eq, ne } from 'drizzle-orm';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { db } from '$lib/server/db';
import { branch, location } from '$lib/server/db/schema';
import { orgCrud, orgIdOf } from '$lib/server/tenant';
import { belongsToOrg, branchOptions } from '$lib/server/options';
import { add, edit } from './schema';
import type { Actions, PageServerLoad, RequestEvent } from './$types';
import { m } from '$lib/paraglide/messages.js';
import { refuseAction } from '$lib/server/actions';

/**
 * Transit locations are made by the system, one per branch, to hold transfers on the road. They
 * are not listed here and cannot be changed or deleted: stock in them moves only by being received.
 */
const TRANSIT = () => m.admin_loc_transit_kept();

const crud = orgCrud({
	table: location,
	label: () => m.common_rec_location(),
	addSchema: add,
	editSchema: edit,
	permission: 'settings.manage',
	audit: 'location',
	bulkOnly: ne(location.kind, 'transit'),
	transform: async (values, event, before) => {
		if ((before as typeof location.$inferSelect | undefined)?.kind === 'transit') {
			throw new WriteRefused('name', TRANSIT());
		}
		await belongsToOrg(branch, values.branchId, orgIdOf(event.locals), 'branchId', 'branch');
		return values;
	}
});

export const load: PageServerLoad = async (event) => {
	const [page, branchList] = await Promise.all([
		crud.load(event),
		branchOptions(orgIdOf(event.locals))
	]);
	// `childCrud` returns the table's own columns; the list shows the branch by name.
	const names = new Map(branchList.map((b) => [b.value, b.name]));
	return {
		...page,
		rows: (page.rows as (typeof location.$inferSelect)[])
			.filter((row) => row.kind !== 'transit')
			.map((row) => ({
				...row,
				branch: names.get(row.branchId) ?? '—'
			})),
		branchList
	};
};

async function isTransit(event: RequestEvent) {
	const data = await event.request.clone().formData();
	const id = Number(data.get('id'));
	if (!id) return false;
	const [row] = await db
		.select({ kind: location.kind })
		.from(location)
		.where(and(eq(location.id, id), eq(location.orgId, orgIdOf(event.locals))));
	return row?.kind === 'transit';
}

export const actions: Actions = {
	add: crud.actions.add,
	edit: crud.actions.edit,
	delete: async (event) => {
		if (await isTransit(event)) return refuseAction(event, TRANSIT());
		return crud.actions.delete(event);
	},
	bulkActivate: crud.actions.bulkActivate,
	bulkDeactivate: crud.actions.bulkDeactivate,
	bulkDelete: crud.actions.bulkDelete
};
