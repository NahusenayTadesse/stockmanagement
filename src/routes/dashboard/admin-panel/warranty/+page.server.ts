import { error, redirect } from '@sveltejs/kit';
import { superValidate } from 'sveltekit-superforms';
import { zod4 } from 'sveltekit-superforms/adapters';
import { requirePermission } from '@nahu/admin-kit/server/permissions';
import { orgIdOf } from '$lib/server/tenant';
import { requireFeature } from '$lib/server/features';
import { deleteTemplate, listTemplates, saveTemplate } from '$lib/server/warranty';
import { flashDone, invalidForm, refuseAction } from '$lib/server/actions';
import { warrantySchema } from '$lib/schemas/warranty';
import { builtInWarranty } from '$lib/warranty';
import { m } from '$lib/paraglide/messages.js';
import { getLocale } from '$lib/paraglide/runtime';
import { currentOrganization } from '../organization.server';
import type { Actions, PageServerLoad, RequestEvent } from './$types';

/**
 * Settings → Warranty: the wording of the certificate printed for a sale. One template is open at
 * a time (`?id=`, or `?id=new`); with none saved yet, the form starts from the built-in wording.
 */
export const load: PageServerLoad = async ({ locals, url }) => {
	const orgId = orgIdOf(locals);
	const [templates, org] = await Promise.all([listTemplates(orgId), currentOrganization(orgId)]);

	const asked = url.searchParams.get('id');
	const selected =
		asked === 'new'
			? null
			: asked
				? (templates.find((t) => t.id === Number(asked)) ??
					error(404, m.sales_warranty_not_found()))
				: (templates[0] ?? null);

	const start = builtInWarranty(getLocale());
	const form = await superValidate(
		selected
			? {
					id: selected.id,
					name: selected.name,
					title: selected.title,
					body: selected.body,
					accent: selected.accent,
					isDefault: selected.isDefault
				}
			: {
					name: templates.length ? '' : m.sales_warranty_standard_name(),
					title: start.title,
					body: start.body,
					accent: start.accent,
					isDefault: !templates.length
				},
		zod4(warrantySchema),
		{ errors: false }
	);

	return {
		templates: templates.map((t) => ({ id: t.id, name: t.name, isDefault: t.isDefault })),
		selectedId: selected?.id ?? null,
		form,
		business: {
			name: org.name,
			logo: org.logo,
			address: org.address,
			phone: org.phone,
			tin: org.tin
		}
	};
};

function guard(event: RequestEvent) {
	requirePermission(event.locals, 'settings.manage');
	requireFeature(event.locals, 'warranty');
	return orgIdOf(event.locals);
}

export const actions: Actions = {
	save: async (event) => {
		const orgId = guard(event);
		const form = await superValidate(event.request, zod4(warrantySchema));
		if (!form.valid) return invalidForm(form);
		const id = await saveTemplate(event, orgId, form.data);
		if (!id) error(404, m.sales_warranty_not_found());
		flashDone(event, m.sales_warranty_saved({ name: form.data.name }));
		redirect(303, `/dashboard/admin-panel/warranty?id=${id}`);
	},
	delete: async (event) => {
		const orgId = guard(event);
		const id = Number((await event.request.formData()).get('id'));
		if (!id || !(await deleteTemplate(event, orgId, id))) {
			return refuseAction(event, m.sales_warranty_not_found(), 404);
		}
		flashDone(event, m.sales_warranty_deleted());
		redirect(303, '/dashboard/admin-panel/warranty');
	}
};
