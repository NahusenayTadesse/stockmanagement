import { error } from '@sveltejs/kit';
import { effectivePermissions } from '@nahu/admin-kit/access';
import { visibleApps } from '@nahu/admin-kit/navigation';
import { access } from '$lib/access';
import { APPS } from '$lib/navigation';
import { appTasks } from '$lib/server/appTasks';
import type { PageServerLoad } from './$types';

/**
 * An app's front page: what is waiting in it, and its screens. Only for an app with a page of its
 * own (`url` under `/dashboard/apps/`), and only for a viewer who may open something in it — the
 * same test that puts its tile on the launcher.
 */
export const load: PageServerLoad = async ({ locals, params }) => {
	const permissions = effectivePermissions(access, locals.permList, locals.isSuperAdmin);
	const shown = visibleApps(APPS, (url) =>
		access.canVisit(url, permissions, locals.features)
	).find(
		(app) => app.id === params.app && app.url === `/dashboard/apps/${app.id}`
	);
	if (!shown) error(404);

	const tasks = await appTasks(locals, shown.id);
	return { app: shown.id, tasks: tasks[shown.id] ?? [] };
};
