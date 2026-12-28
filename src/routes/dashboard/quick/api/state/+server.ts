import { json } from '@sveltejs/kit';
import { requirePermission } from '@nahu/admin-kit/server/permissions';
import { quickState } from '$lib/server/quick';

/** The screen's figures again, for a phone that is online and wants them fresh. */
export const GET = async ({ locals, url }) => {
	requirePermission(locals, 'sales.record');
	const place = Number(url.searchParams.get('place')) || null;
	return json(await quickState(locals, place), { headers: { 'cache-control': 'no-store' } });
};
