import { hasPermission } from '@nahu/admin-kit/server/permissions';
import { localToday } from '@nahu/admin-kit/time';
import { db } from '$lib/server/db';
import { orgIdOf } from '$lib/server/tenant';
import { promoCodes, salesPersonOptions, settingsOf } from '$lib/server/commissions';
import { commissionActions, commissionForms } from '$lib/server/commissions/actions';
import type { PageServerLoad } from './$types';

/** Promo codes: whose each is, the discount it gives, and how often it was used. */
export const load: PageServerLoad = async ({ locals }) => {
	const orgId = orgIdOf(locals);
	const today = localToday();
	const [codes, people, settings, forms] = await Promise.all([
		promoCodes(orgId),
		salesPersonOptions(orgId),
		settingsOf(orgId, db),
		commissionForms(today)
	]);
	return {
		today,
		codes,
		people,
		settings,
		forms,
		canManage: hasPermission(locals, 'commissions.manage')
	};
};

export const actions = commissionActions;
