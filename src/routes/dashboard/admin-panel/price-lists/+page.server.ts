import { priceList } from '$lib/server/db/schema';
import { orgCrud } from '$lib/server/tenant';
import { add, edit } from './schema';
import { m } from '$lib/paraglide/messages.js';
import type { PageServerLoad } from './$types';

const crud = orgCrud({
	table: priceList,
	label: () => m.common_rec_price_list(),
	addSchema: add,
	editSchema: edit,
	permission: 'settings.manage',
	audit: 'price_list',
	transform: (values) => ({ ...values, note: values.note || null })
});

export const load: PageServerLoad = async (event) => {
	const page = await crud.load(event);
	// The list's on/off field is `status`; a price list keeps it as `isActive`.
	return {
		...page,
		rows: (page.rows as (typeof priceList.$inferSelect)[]).map((row) => ({
			...row,
			status: row.isActive
		}))
	};
};
export const actions = crud.actions;
