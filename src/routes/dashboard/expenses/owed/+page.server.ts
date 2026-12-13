import { superValidate } from 'sveltekit-superforms';
import { zod4 } from 'sveltekit-superforms/adapters';
import { hasPermission, requirePermission } from '@nahu/admin-kit/server/permissions';
import { localToday } from '@nahu/admin-kit/time';
import { formatETB } from '@nahu/admin-kit/global';
import { db } from '$lib/server/db';
import { orgIdOf } from '$lib/server/tenant';
import { methodOptions } from '$lib/server/options';
import {
	byPerson,
	owedToStaff,
	reimburse,
	reimbursementPayments
} from '$lib/server/reimbursements';
import { attemptForm, invalidForm } from '$lib/server/actions';
import { idList, reimbursePay } from '$lib/schemas/owed';
import { m } from '$lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

/** What staff paid from their own pockets and are owed, and paying them back. */
export const load: PageServerLoad = async ({ locals }) => {
	const orgId = orgIdOf(locals);
	const today = localToday();
	const [rows, payments, methods, form] = await Promise.all([
		owedToStaff(orgId),
		reimbursementPayments(orgId),
		methodOptions(orgId),
		superValidate({ occurredOn: today }, zod4(reimbursePay), { errors: false })
	]);
	return {
		today,
		rows,
		people: byPerson(rows),
		payments,
		methods,
		form,
		canPay: hasPermission(locals, 'transactions.manage')
	};
};

export const actions: Actions = {
	/** One person paid back for the expenses posted with them. */
	pay: async (event) => {
		requirePermission(event.locals, 'transactions.manage');
		const orgId = orgIdOf(event.locals);
		const form = await superValidate(event.request, zod4(reimbursePay));
		if (!form.valid) return invalidForm(form);
		return attemptForm(form, async () => {
			const paid = await db.transaction((tx) =>
				reimburse(tx, event, orgId, { ...form.data, ids: idList(form.data.ids) })
			);
			return m.reimburse_paid({ name: paid.name, amount: formatETB(paid.amount) });
		});
	}
};
