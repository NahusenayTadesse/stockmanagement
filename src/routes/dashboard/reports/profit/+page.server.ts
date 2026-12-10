import { localToday } from '@nahu/admin-kit/time';
import { orgIdOf } from '$lib/server/tenant';
import { branchScope } from '$lib/server/scope';
import { hasFeature } from '$lib/server/features';
import { reportFilters } from '$lib/server/analysis';
import { datePresets } from '$lib/server/transactions';
import { profitReport } from '$lib/server/profit';
import type { PageServerLoad } from './$types';

/** Opens on this Ethiopian month: the period a business here closes its books by. */
export const load: PageServerLoad = async ({ locals, url }) => {
	const orgId = orgIdOf(locals);
	const today = localToday();
	const presets = datePresets(today);
	const params = new URLSearchParams(url.searchParams);
	if (!params.get('from') && !params.get('to')) {
		const month = presets.find((p) => p.key === 'month')!;
		params.set('from', month.from);
		params.set('to', month.to);
	}

	const scope = await branchScope(locals);
	const place = await reportFilters(orgId, scope, params, { today, days: 30 });
	const branchIds = place.branchId ? [place.branchId] : scope;
	const report = await profitReport(orgId, { from: place.from, to: place.to, branchIds });

	return {
		branches: place.branches,
		branchId: place.branchId,
		from: place.from,
		to: place.to,
		presets,
		report,
		tracksExpenses: hasFeature(locals, 'expenses')
	};
};
