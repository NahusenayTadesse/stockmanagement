import { db } from '$lib/server/db';
import { orgIdOf } from '$lib/server/tenant';
import { viewScope } from '$lib/server/scope';
import { dashboardStats } from '$lib/server/stock/queries';

/**
 * Every item at or under its reorder level, up to a ceiling no store reaches, so the table
 * searches, filters and pages the whole list rather than one page of it.
 */
const MOST = 5000;

export const load = async ({ locals, url }) => {
	const stats = await dashboardStats(orgIdOf(locals), await viewScope(locals, url), db, {
		limit: MOST,
		offset: 0
	});
	return { rows: stats.lowStock, total: stats.lowStockCount };
};
