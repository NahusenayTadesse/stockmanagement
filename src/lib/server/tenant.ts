import { error, type RequestEvent } from '@sveltejs/kit';
import type { SQL } from 'drizzle-orm';
import { childCrud, type ChildCrudOptions } from '@nahu/admin-kit/server/childCrud';
import { bulkActions, type BulkOptions } from '$lib/server/bulk';
import { m } from '$lib/paraglide/messages.js';

/**
 * The viewer's organization. Set in `hooks.server.ts` from the user row — never from the URL,
 * a cookie or a form — so it is the one value every tenant-scoped query can trust.
 */
export function orgIdOf(locals: App.Locals): number {
	if (!locals.orgId) error(403, m.admin_tenant_no_business());
	return locals.orgId;
}

/**
 * The kit's `childCrud`, with the organization as the owner.
 *
 * `childCrud` already does what a tenant table needs: every read is filtered by the owner, the
 * owner id is stamped on insert from the server, and edits and deletes match the owner as well
 * as the row id, so a row id from another business matches nothing. Using it with `orgId` as the
 * owner column is the whole of tenant scoping for simple lists.
 *
 * Returns the `load`/`actions` shape `LookupPage` expects (`?/add`, `?/edit`, `?/delete`), plus
 * the bulk actions for ticked rows (`?/bulkActivate`, `?/bulkDeactivate`, `?/bulkDelete`);
 * `bulkOnly` keeps rows out of those.
 */
export function orgCrud(options: Omit<ChildCrudOptions, 'ownerColumn'> & { bulkOnly?: SQL }) {
	const crud = childCrud({ ...options, ownerColumn: 'orgId' });
	const bulk = bulkActions({
		table: options.table as unknown as BulkOptions['table'],
		permission: options.permission,
		audit: options.audit,
		only: options.bulkOnly
	});

	return {
		load: (event: Pick<RequestEvent, 'locals'>) => crud.load(orgIdOf(event.locals)),
		actions: {
			add: (event: RequestEvent) => crud.actions.add(event, orgIdOf(event.locals)),
			edit: (event: RequestEvent) => crud.actions.edit(event, orgIdOf(event.locals)),
			delete: (event: RequestEvent) => crud.actions.delete(event, orgIdOf(event.locals)),
			bulkActivate: (event: RequestEvent) => bulk.bulkActivate(event, orgIdOf(event.locals)),
			bulkDeactivate: (event: RequestEvent) => bulk.bulkDeactivate(event, orgIdOf(event.locals)),
			bulkDelete: (event: RequestEvent) => bulk.bulkDelete(event, orgIdOf(event.locals))
		}
	};
}
