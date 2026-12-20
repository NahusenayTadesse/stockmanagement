import { hasPermission } from '@nahu/admin-kit/server/permissions';
import { localToday } from '@nahu/admin-kit/time';
import { orgIdOf } from '$lib/server/tenant';
import { methodOptions } from '$lib/server/options';
import { datePresets } from '$lib/server/transactions';
import {
	calculatorItems,
	commissionPayments,
	commissionRules,
	commissionStatement,
	commissionTiers,
	periodOf,
	salesPersonOptions
} from '$lib/server/commissions';
import { commissionActions, commissionForms } from '$lib/server/commissions/actions';
import type { PageServerLoad } from './$types';

/**
 * Commission: for each sales person, what they sold and earned over the period, what they are
 * owed now, and paying them — with a calculator for "what would this sale earn?".
 */
export const load: PageServerLoad = async ({ locals, url }) => {
	const orgId = orgIdOf(locals);
	const today = localToday();
	const period = periodOf(url.searchParams, today);
	const canSeeCost = hasPermission(locals, 'profit.view');
	const [statement, payments, people, methods, rules, tiers, items, forms] = await Promise.all([
		commissionStatement(orgId, { ...period, today }),
		commissionPayments(orgId),
		salesPersonOptions(orgId),
		methodOptions(orgId),
		commissionRules(orgId),
		commissionTiers(orgId),
		calculatorItems(orgId, canSeeCost),
		commissionForms(today)
	]);
	return {
		today,
		...period,
		presets: datePresets(today).filter((p) => p.key !== 'today'),
		statement,
		payments,
		people,
		methods,
		rules,
		tiers,
		items,
		forms,
		canSeeCost,
		canPay: hasPermission(locals, 'commissions.pay'),
		canManage: hasPermission(locals, 'commissions.manage')
	};
};

export const actions = commissionActions;
