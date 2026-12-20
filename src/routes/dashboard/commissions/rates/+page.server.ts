import { superValidate } from 'sveltekit-superforms';
import { zod4 } from 'sveltekit-superforms/adapters';
import { hasPermission } from '@nahu/admin-kit/server/permissions';
import { localToday } from '@nahu/admin-kit/time';
import { db } from '$lib/server/db';
import { orgIdOf } from '$lib/server/tenant';
import { hasFeature } from '$lib/server/features';
import { categoryOptions, saleItemOptions } from '$lib/server/options';
import {
	commissionRules,
	commissionTiers,
	salesPersonOptions,
	settingsOf
} from '$lib/server/commissions';
import { commissionActions, commissionForms } from '$lib/server/commissions/actions';
import { settingsSave } from '$lib/schemas/commissions';
import type { PageServerLoad } from './$types';

/**
 * Commission rates and monthly bonuses, and how commission works for the business: who may be a
 * sales person, who a sale with nobody picked goes to, when commission on credit may be paid.
 */
export const load: PageServerLoad = async ({ locals }) => {
	const orgId = orgIdOf(locals);
	const today = localToday();
	const settings = await settingsOf(orgId, db);
	const [rules, tiers, people, items, categories, forms, settingsForm] = await Promise.all([
		commissionRules(orgId),
		commissionTiers(orgId),
		salesPersonOptions(orgId),
		saleItemOptions(orgId),
		categoryOptions(orgId),
		commissionForms(today),
		superValidate(settings, zod4(settingsSave), { errors: false })
	]);
	return {
		today,
		rules,
		tiers,
		people,
		items,
		categories,
		forms,
		settings,
		settingsForm,
		sms: hasFeature(locals, 'sms'),
		credit: hasFeature(locals, 'credit'),
		canManage: hasPermission(locals, 'commissions.manage')
	};
};

export const actions = commissionActions;
