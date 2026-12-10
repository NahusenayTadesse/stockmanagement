import { message, setError, superValidate } from 'sveltekit-superforms';
import { zod4 } from 'sveltekit-superforms/adapters';
import { isDuplicateKey } from '@nahu/admin-kit/server/dbErrors';
import { hasPermission, requirePermission } from '@nahu/admin-kit/server/permissions';
import { db } from '$lib/server/db';
import { supplier } from '$lib/server/db/schema';
import { orgIdOf } from '$lib/server/tenant';
import { bulkActions } from '$lib/server/bulk';
import { supplierList, supplierValues } from '$lib/server/suppliers';
import { supplierSchema } from '$lib/schemas/suppliers';
import { invalidForm } from '$lib/server/actions';
import { m } from '$lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => ({
	suppliers: await supplierList(orgIdOf(locals)),
	form: await superValidate(zod4(supplierSchema)),
	canManage: hasPermission(locals, 'suppliers.manage')
});

/** Ticked suppliers switched on or off together. Never deleted: their sales and payments stay theirs. */
const bulk = bulkActions({ table: supplier, permission: 'suppliers.manage', audit: 'supplier' });

export const actions: Actions = {
	bulkActivate: (event) => bulk.bulkActivate(event, orgIdOf(event.locals)),
	bulkDeactivate: (event) => bulk.bulkDeactivate(event, orgIdOf(event.locals)),

	/**
	 * Adds a supplier. Also the target of the "+ New supplier" dialog on other pages, which is why
	 * it returns the new supplier as a picker option: the form that asked selects it straight away.
	 */
	add: async (event) => {
		requirePermission(event.locals, 'suppliers.manage');
		const orgId = orgIdOf(event.locals);
		const form = await superValidate(event.request, zod4(supplierSchema));
		if (!form.valid) return invalidForm(form);

		try {
			const values = supplierValues(form.data);
			const [row] = await db
				.insert(supplier)
				.values({ ...values, orgId, createdBy: event.locals.user?.id })
				.$returningId();
			form.message = { type: 'success', text: m.purchasing_x_added({ name: values.name }) };
			return { form, supplier: { value: row.id, name: `${values.name} · ${values.phone}` } };
		} catch (err) {
			if (isDuplicateKey(err)) {
				setError(form, 'name', m.purchasing_supplier_name_exists());
				return message(
					form,
					{ type: 'error', text: m.purchasing_supplier_exists() },
					{ status: 409 }
				);
			}
			throw err;
		}
	}
};
