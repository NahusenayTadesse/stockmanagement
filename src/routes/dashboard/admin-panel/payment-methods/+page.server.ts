import { paymentMethod } from '$lib/server/db/schema';
import { orgCrud } from '$lib/server/tenant';
import { add, edit } from './schema';
import { m } from '$lib/paraglide/messages.js';
import { cents } from '$lib/money';

const crud = orgCrud({
	table: paymentMethod,
	label: () => m.common_rec_payment_method(),
	addSchema: add,
	editSchema: edit,
	permission: 'settings.manage',
	audit: 'payment_method',
	// No opening day: the balance counts every payment through it.
	transform: (values) => ({
		...values,
		openingDate: values.openingDate || null,
		openingBalance: cents(Number(values.openingBalance ?? 0))
	})
});

export const load = crud.load;
export const actions = crud.actions;
