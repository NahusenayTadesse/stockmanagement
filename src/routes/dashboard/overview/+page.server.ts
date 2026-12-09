import { branchOptions } from '$lib/server/options';
import { orgIdOf } from '$lib/server/tenant';
import { hasPermission } from '@nahu/admin-kit/server/permissions';
import { dashboardStats } from '$lib/server/stock/queries';
import { localToday } from '@nahu/admin-kit/time';
import { datePresets, transactionTotals } from '$lib/server/transactions';
import { hasFeature } from '$lib/server/features';
import { creditSummary } from '$lib/server/credit';
import { branchScope, viewScope, inScope } from '$lib/server/scope';
import type { PageServerLoad } from './$types';

/**
 * The business at a glance — stock value, money in and out, credit, expiry and reorder — for one
 * branch or all of them. Was the dashboard's home; the home is now the app launcher.
 */
export const load: PageServerLoad = async ({ locals, url }) => {
	const orgId = orgIdOf(locals);
	const scope = await viewScope(locals, url);
	const authorized = await branchScope(locals);
	const branches = (await branchOptions(orgId)).filter((b) => inScope(authorized, b.value));
	const selectedBranch = Number(url.searchParams.get('branch')) || 0;
	const periods = datePresets(localToday());
	const period =
		periods.find((p) => p.key === url.searchParams.get('period')) ??
		periods.find((p) => p.key === 'month')!;

	// This Ethiopian month's money, for whoever may see transactions.
	let money = null;
	// The money book's figures, for a business that keeps one.
	if (hasPermission(locals, 'transactions.view') && hasFeature(locals, 'money')) {
		const month = period;
		money = {
			from: month.from,
			to: month.to,
			...(await transactionTotals(orgId, {
				from: month.from,
				to: month.to,
				direction: '',
				status: '',
				purpose: '',
				methodId: 0,
				branchId: selectedBranch,
				q: ''
			}))
		};
	}

	// The home page is open to every signed-in user; the stock figures are not.
	const stats = hasPermission(locals, 'stock.view') ? await dashboardStats(orgId, scope) : null;
	// Credit (ዱቤ): what customers owe, for a business that sells and a viewer who sees customers.
	let credit = null;
	if (hasPermission(locals, 'customers.view') && hasFeature(locals, 'credit')) {
		const all = await creditSummary(orgId);
		credit = {
			owed: all.reduce((s, c) => s + Math.max(0, c.balance), 0),
			debtors: all.filter((c) => c.balance > 0).length,
			overdue: all.reduce((s, c) => s + c.overdue, 0),
			overLimit: all.filter((c) => c.overLimit).length
		};
	}
	return { stats, money, credit, branches, selectedBranch, period: period.key, periods };
};
