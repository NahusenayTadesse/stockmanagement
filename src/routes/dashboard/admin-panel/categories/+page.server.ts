import { category } from '$lib/server/db/schema';
import { orgCrud } from '$lib/server/tenant';
import { add, edit } from '$lib/schemas/categories';
import { m } from '$lib/paraglide/messages.js';
import { hasFeature } from '$lib/server/features';
import { CATEGORY_EXPIRY_FIELDS } from '$lib/lookups';

const crud = orgCrud({
	table: category,
	label: () => m.common_rec_category(),
	addSchema: add,
	editSchema: edit,
	permission: 'settings.manage',
	audit: 'category',
	// Without batches and expiry dates the shelf-life fields are not on the form: kept as they were.
	transform: (values, event, before) => {
		if (before && !hasFeature(event.locals, 'lots')) {
			for (const key of CATEGORY_EXPIRY_FIELDS) values[key] = before[key];
		}
		return values;
	}
});

export const load = crud.load;
export const actions = crud.actions;
