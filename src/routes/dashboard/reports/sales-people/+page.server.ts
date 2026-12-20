import { hasPermission } from '@nahu/admin-kit/server/permissions';
import { localToday } from '@nahu/admin-kit/time';
import { orgIdOf } from '$lib/server/tenant';
import { branchScope } from '$lib/server/scope';
import { hasFeature } from '$lib/server/features';
import { reportFilters } from '$lib/server/analysis';
import { datePresets } from '$lib/server/transactions';
import { categoryOptions } from '$lib/server/options';
import { promoCodes } from '$lib/server/commissions';
import { sellerOptions, topSellers, type SellerFilter } from '$lib/server/commissions/report';
import type { PageServerLoad } from './$types';

/** Who sold the most, opening on this Ethiopian month, with filters for sales people. */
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
	// A sales person's page links here by their id.
	if (params.get('person') && !params.get('seller'))
		params.set('seller', `p${params.get('person')}`);

	const scope = await branchScope(locals);
	const place = await reportFilters(orgId, scope, params, { today, days: 30 });
	const commissions = hasFeature(locals, 'commissions');
	const kind = params.get('kind');
	const filter: SellerFilter = {
		from: place.from,
		to: place.to,
		branchIds: place.branchId ? [place.branchId] : scope,
		seller: params.get('seller') || null,
		categoryId: Number(params.get('category')) || null,
		kind: kind === 'staff' || kind === 'outside' || kind === 'none' ? kind : null,
		promoCodeId: Number(params.get('code')) || null
	};
	const [report, sellers, categories, codes] = await Promise.all([
		topSellers(orgId, filter),
		sellerOptions(orgId),
		categoryOptions(orgId),
		commissions ? promoCodes(orgId) : Promise.resolve([])
	]);
	return {
		branches: place.branches,
		branchId: place.branchId,
		from: place.from,
		to: place.to,
		presets,
		filter,
		report,
		sellers,
		categories,
		codes: codes.map((c) => ({ value: c.id, name: c.code })),
		commissions,
		canSeeProfit: hasPermission(locals, 'profit.view')
	};
};
