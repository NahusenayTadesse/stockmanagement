/**
 * Bulk actions on a list: the rows a person ticked, switched on or off or removed in one go.
 *
 * The page posts the picked ids as `ids` ("4,9,12"). Every write here matches the business as
 * well as the id, skips removed rows, and is audited row by row like the one-at-a-time action it
 * stands for — a bulk run is many ordinary changes, not one special one.
 */
import { error, type RequestEvent } from '@sveltejs/kit';
import { and, eq, inArray, isNull, type SQL } from 'drizzle-orm';
import type { AnyMySqlColumn, MySqlTable } from 'drizzle-orm/mysql-core';
import { requirePermission } from '@nahu/admin-kit/server/permissions';
import { recordAudit, type AuditedTable } from '@nahu/admin-kit/server/audit';
import { deletionStamp } from '@nahu/admin-kit/server/softDelete';
import { db } from '$lib/server/db';
import { flashDone, refuseAction } from '$lib/server/actions';
import { m } from '$lib/paraglide/messages.js';

/** The most rows one bulk action takes. */
export const BULK_LIMIT = 500;

/** The rows a bulk action was asked about: `ids`, posted as "4,9,12". Repeats and junk dropped. */
export async function postedIds(request: Request): Promise<number[]> {
	const raw = String((await request.formData()).get('ids') ?? '');
	const ids = [
		...new Set(
			raw
				.split(',')
				.map(Number)
				.filter((n) => Number.isInteger(n) && n > 0)
		)
	];
	if (ids.length > BULK_LIMIT) error(400, m.common_bulk_too_many({ max: BULK_LIMIT }));
	return ids;
}

/** Answers a bulk run: how many it changed, or that it changed nothing. */
export function bulkDone(event: Pick<RequestEvent, 'cookies'>, count: number, text: string) {
	if (!count) return refuseAction(event, m.common_bulk_nothing());
	flashDone(event, text);
	return { done: true as const, count };
}

/** A business's list: an id, the business, a soft-delete marker and an on/off flag. */
type BulkTable = MySqlTable & {
	id: AnyMySqlColumn;
	orgId: AnyMySqlColumn;
	deletedAt: AnyMySqlColumn;
	status?: AnyMySqlColumn;
	isActive?: AnyMySqlColumn;
	updatedBy?: AnyMySqlColumn;
};

export type BulkOptions = {
	table: BulkTable;
	/** The permission the list's own writes need. */
	permission?: string;
	/** The audit name of `table`, as for its one-at-a-time writes. */
	audit?: AuditedTable;
	/** Rows a bulk action never touches (a location kept for transfers in transit). */
	only?: SQL;
};

/**
 * `bulkActivate`, `bulkDeactivate` and `bulkDelete` for one business's list.
 *
 * Deleting in bulk is for a super admin, as the per-row delete button is: emptying a list by
 * accident is the one mistake here that a second click does not undo.
 */
export function bulkActions({ table, permission, audit, only }: BulkOptions) {
	// Lookup tables call the flag `status`; main records `isActive`. A missing flag counts as on.
	const flagKey = 'status' in table ? 'status' : 'isActive';
	const flag = table[flagKey];

	/** The picked rows this business still has, with their flag. */
	async function picked(event: RequestEvent, orgId: number) {
		const ids = await postedIds(event.request);
		if (!ids.length) return [];
		const rows = await db
			.select({ id: table.id, on: flag ?? table.id })
			.from(table as MySqlTable)
			.where(and(inArray(table.id, ids), eq(table.orgId, orgId), isNull(table.deletedAt), only));
		return rows.map((row) => ({ id: Number(row.id), on: flag ? row.on !== false : true }));
	}

	async function setActive(event: RequestEvent, orgId: number, on: boolean) {
		if (permission) requirePermission(event.locals, permission);
		if (!flag) error(400);
		const rows = (await picked(event, orgId)).filter((row) => row.on !== on);
		if (rows.length) {
			await db.transaction(async (tx) => {
				await tx
					.update(table as MySqlTable)
					.set({
						[flagKey]: on,
						...(table.updatedBy ? { updatedBy: event.locals.user?.id } : {})
					} as never)
					.where(
						inArray(
							table.id,
							rows.map((row) => row.id)
						)
					);
				if (audit) {
					for (const row of rows) {
						await recordAudit(tx, event, {
							table: audit,
							recordId: row.id,
							action: 'update',
							before: { [flagKey]: !on },
							after: { [flagKey]: on }
						});
					}
				}
			});
		}
		const count = rows.length;
		return bulkDone(
			event,
			count,
			on ? m.common_bulk_activated({ count }) : m.common_bulk_deactivated({ count })
		);
	}

	return {
		bulkActivate: (event: RequestEvent, orgId: number) => setActive(event, orgId, true),
		bulkDeactivate: (event: RequestEvent, orgId: number) => setActive(event, orgId, false),
		bulkDelete: async (event: RequestEvent, orgId: number) => {
			if (permission) requirePermission(event.locals, permission);
			if (!event.locals.isSuperAdmin) error(403);
			const rows = await picked(event, orgId);
			if (rows.length) {
				await db.transaction(async (tx) => {
					await tx
						.update(table as MySqlTable)
						.set(deletionStamp(event.locals.user?.id) as never)
						.where(
							inArray(
								table.id,
								rows.map((row) => row.id)
							)
						);
					if (audit) {
						for (const row of rows) {
							await recordAudit(tx, event, { table: audit, recordId: row.id, action: 'delete' });
						}
					}
				});
			}
			const count = rows.length;
			return bulkDone(event, count, m.common_bulk_deleted({ count }));
		}
	};
}
