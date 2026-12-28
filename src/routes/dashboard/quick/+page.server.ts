import { requirePermission } from '@nahu/admin-kit/server/permissions';
import { quickState } from '$lib/server/quick';

/**
 * The Quick store opens with everything it needs in the page, so a phone that was online once can
 * open it again with no connection: the page is kept for that (`src/service-worker`) and the
 * figures are kept in the phone's own storage (`$lib/quick/store.svelte.ts`).
 */
export const load = async ({ locals, url }) => {
	requirePermission(locals, 'sales.record');
	const place = Number(url.searchParams.get('place')) || null;
	return { state: await quickState(locals, place), user: locals.user?.name ?? '' };
};
