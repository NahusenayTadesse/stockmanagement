import { paymentMethod } from '$lib/server/db/schema';
import { orgCrud } from '$lib/server/tenant';
import { ne } from 'drizzle-orm';
import { m } from '$lib/paraglide/messages.js';
import { add, edit } from './schema';

/**
 * The accounts the Quick store lists when a sale is paid by transfer. They are the business's
 * payment methods (so each keeps its own balance in the money book), minus cash.
 */
const crud = orgCrud({
	table: paymentMethod,
	label: () => m.admin_ba_entity(),
	addSchema: add,
	editSchema: edit,
	permission: 'settings.manage',
	audit: 'payment_method',
	uniqueField: 'name',
	// Cash is not an account: it cannot be changed or removed here.
	bulkOnly: ne(paymentMethod.kind, 'cash')
});

export const load = async (event: Parameters<typeof crud.load>[0]) => {
	const data = await crud.load(event);
	return {
		...data,
		rows: (data.rows as { id: number; kind?: string }[]).filter(
			(r) => r.kind === 'bank' || r.kind === 'mobile_money'
		)
	};
};
export const actions = crud.actions;
