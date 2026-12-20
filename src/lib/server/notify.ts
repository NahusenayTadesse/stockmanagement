/**
 * Telling people things in the app — the bell in the top bar and `/dashboard/notifications`.
 *
 * A notification is written with the change it tells of, in the same database transaction, so a
 * change that rolls back tells nobody. Only its kind and facts are stored; the words are written
 * when it is read, in the reader's language (`NOTICES`), so an Amharic reader sees Amharic
 * whoever caused it.
 *
 * Nothing here makes a write fail: someone who cannot be reached is skipped, and nobody is ever
 * told about what they did themselves.
 */
import { and, desc, eq, inArray, isNull, lt, sql } from 'drizzle-orm';
import { notDeleted } from '@nahu/admin-kit/server/softDelete';
import { db } from '$lib/server/db';
import {
	notification,
	permissions,
	rolePermissions,
	roles,
	specialPermissions,
	user,
	userBranch
} from '$lib/server/db/schema';
import type { Tx } from '$lib/server/stock/ledger';
import { formatETB } from '@nahu/admin-kit/global';
import { ethiopianDay } from '$lib/format';
import { m } from '$lib/paraglide/messages.js';

/** The database or a transaction: whatever the change being told of was written with. */
type Writer = Pick<typeof db, 'select' | 'selectDistinct' | 'insert'>;
type Reader = Pick<typeof db, 'select'>;

export type NoticeParams = Record<string, string | number | null>;

/** Every kind of notification, with its words. A kind's facts are what its sentence needs. */
const NOTICES = {
	'approval.waiting': (p: NoticeParams) => ({
		title: m.notify_approval_waiting({ what: approvalWhat(p) }),
		body: m.notify_approval_waiting_body({ value: formatETB(Number(p.value)), by: str(p.by) })
	}),
	'approval.decided': (p: NoticeParams) => ({
		title:
			p.approved === 1
				? m.notify_approval_approved({ what: approvalWhat(p) })
				: m.notify_approval_rejected({ what: approvalWhat(p) }),
		body: p.note ? m.notify_said({ by: str(p.by), note: str(p.note) }) : str(p.by)
	}),
	'requisition.submitted': (p: NoticeParams) => ({
		title: m.notify_requisition_submitted({ number: str(p.number), department: str(p.department) }),
		body: m.notify_requisition_lines({ count: Number(p.lines) })
	}),
	'requisition.decided': (p: NoticeParams) => ({
		title:
			p.approved === 1
				? m.notify_requisition_approved({ number: str(p.number) })
				: m.notify_requisition_rejected({ number: str(p.number) }),
		body: p.note ? m.notify_said({ by: str(p.by), note: str(p.note) }) : str(p.by)
	}),
	'transfer.sent': (p: NoticeParams) => ({
		title: m.notify_transfer_sent({ number: str(p.number), to: str(p.to) }),
		body: m.notify_transfer_sent_body({ from: str(p.from), by: str(p.by) })
	}),
	'stock.added_at_sale': (p: NoticeParams) => ({
		title: m.notify_added_at_sale({ sale: str(p.sale) }),
		body: m.notify_added_at_sale_body({ by: str(p.by), count: Number(p.lines) })
	}),
	'payment.rejected': (p: NoticeParams) => ({
		title: m.notify_payment_rejected({
			amount: formatETB(Number(p.amount)),
			date: ethiopianDay(str(p.date))
		}),
		body: m.notify_said({ by: str(p.by), note: str(p.reason) })
	}),
	'reimbursement.owed': (p: NoticeParams) => ({
		title: m.notify_reimbursement_owed({ amount: formatETB(Number(p.amount)) }),
		body: m.notify_reimbursement_owed_body({ what: str(p.what), by: str(p.by) })
	}),
	'commission.paid': (p: NoticeParams) => ({
		title: m.notify_commission_paid({ amount: formatETB(Number(p.amount)) }),
		body: m.notify_reimbursement_paid_body({ method: str(p.method), by: str(p.by) })
	}),
	'commission.code_used': (p: NoticeParams) => ({
		title: m.notify_code_used({ code: str(p.code) }),
		body: m.notify_code_used_body({ sale: str(p.sale), amount: formatETB(Number(p.amount)) })
	}),
	'reimbursement.paid': (p: NoticeParams) => ({
		title: m.notify_reimbursement_paid({ amount: formatETB(Number(p.amount)) }),
		body: m.notify_reimbursement_paid_body({ method: str(p.method), by: str(p.by) })
	})
} satisfies Record<string, (p: NoticeParams) => { title: string; body: string }>;

export type NoticeKind = keyof typeof NOTICES;
export type Notice = { kind: NoticeKind; params: NoticeParams; href: string | null };

const str = (v: string | number | null | undefined) =>
	v === null || v === undefined ? '' : String(v);

/** "Adjustment #12", "Stock count #3", "Purchase order BOL-PO-2019-00004". */
function approvalWhat(p: NoticeParams) {
	const ref = str(p.ref);
	if (p.subject === 'count') return m.notify_subject_count({ ref });
	if (p.subject === 'purchase_order') return m.notify_subject_order({ ref });
	return m.notify_subject_adjustment({ ref });
}

/** A notification's words in the reader's language. An unknown kind still says something. */
export function noticeText(kind: string, params: NoticeParams | null) {
	const words = (NOTICES as Record<string, (p: NoticeParams) => { title: string; body: string }>)[
		kind
	];
	return words ? words(params ?? {}) : { title: m.notify_generic(), body: '' };
}

// ── Writing ───────────────────────────────────────────────────────────────────────────────────

/** Tells each of `userIds` (duplicates and empty ids ignored), leaving out `except`. */
export async function notify(
	writer: Writer,
	orgId: number,
	userIds: (string | null | undefined)[],
	notice: Notice,
	except?: string | null
) {
	const ids = [...new Set(userIds.filter((id): id is string => Boolean(id) && id !== except))];
	if (!ids.length) return 0;
	await writer.insert(notification).values(
		ids.map((userId) => ({
			orgId,
			userId,
			kind: notice.kind,
			params: notice.params,
			href: notice.href?.slice(0, 255) ?? null
		}))
	);
	return ids.length;
}

/**
 * The people in the business who may do `permission` — by their role, or by their own special
 * permissions, which replace the role's (`loadGrant`'s rule) — and who are active. With `branchId`,
 * only those who work there: assigned to it, assigned to no branch, or holding `branches.all`.
 */
export async function holdersOf(
	reader: Pick<typeof db, 'select' | 'selectDistinct'>,
	orgId: number,
	permission: string,
	options: { branchId?: number | null } = {}
): Promise<string[]> {
	const active = and(eq(user.orgId, orgId), eq(user.isActive, true), isNull(user.deletedAt));
	const byRole = (name: string) =>
		reader
			.selectDistinct({ id: user.id })
			.from(user)
			.innerJoin(roles, and(eq(roles.id, user.roleId), eq(roles.isActive, true), notDeleted(roles)))
			.innerJoin(
				rolePermissions,
				and(eq(rolePermissions.roleId, roles.id), notDeleted(rolePermissions))
			)
			.innerJoin(
				permissions,
				and(eq(permissions.id, rolePermissions.permissionId), eq(permissions.name, name))
			)
			.where(active);
	const bySpecial = (name?: string) =>
		reader
			.selectDistinct({ id: user.id })
			.from(user)
			.innerJoin(
				specialPermissions,
				and(eq(specialPermissions.userId, user.id), notDeleted(specialPermissions))
			)
			.innerJoin(
				permissions,
				and(
					eq(permissions.id, specialPermissions.permissionId),
					name ? eq(permissions.name, name) : undefined
				)
			)
			.where(active);

	const [role, special, own] = await Promise.all([
		byRole(permission),
		bySpecial(),
		bySpecial(permission)
	]);
	const replaced = new Set(special.map((r) => r.id));
	const ids = new Set([
		...role.map((r) => r.id).filter((id) => !replaced.has(id)),
		...own.map((r) => r.id)
	]);
	if (!options.branchId || !ids.size) return [...ids];

	// Kept to some branches: only those whose branches include this one, or who see them all.
	const assigned = await reader
		.select({ userId: userBranch.userId, branchId: userBranch.branchId })
		.from(userBranch)
		.where(and(eq(userBranch.orgId, orgId), inArray(userBranch.userId, [...ids])));
	const everywhere = new Set(await holdersOf(reader, orgId, 'branches.all'));
	const branchesOf = new Map<string, number[]>();
	for (const a of assigned)
		branchesOf.set(a.userId, [...(branchesOf.get(a.userId) ?? []), a.branchId]);
	return [...ids].filter((id) => {
		const list = branchesOf.get(id);
		return !list?.length || everywhere.has(id) || list.includes(options.branchId!);
	});
}

/** Tells everyone who may do `permission` (at `branchId`, when given), except `except`. */
export async function notifyHolders(
	writer: Writer,
	orgId: number,
	permission: string,
	notice: Notice,
	options: { except?: string | null; branchId?: number | null } = {}
) {
	const ids = await holdersOf(writer, orgId, permission, { branchId: options.branchId });
	return notify(writer, orgId, ids, notice, options.except);
}

/** A person's name, for a notice's "by". */
export async function nameOf(reader: Reader, userId: string | null | undefined) {
	if (!userId) return '';
	const [row] = await reader.select({ name: user.name }).from(user).where(eq(user.id, userId));
	return row?.name ?? '';
}

// ── Reading ───────────────────────────────────────────────────────────────────────────────────

export async function unreadCount(userId: string, reader: Reader = db) {
	const [row] = await reader
		.select({ n: sql<number>`COUNT(*)` })
		.from(notification)
		.where(and(eq(notification.userId, userId), isNull(notification.readAt)));
	return Number(row?.n ?? 0);
}

/** A person's notifications, newest first, in their language. */
export async function notificationsFor(
	userId: string,
	options: { limit?: number; unreadOnly?: boolean } = {},
	reader: Reader = db
) {
	const rows = await reader
		.select({
			id: notification.id,
			kind: notification.kind,
			params: notification.params,
			href: notification.href,
			readAt: notification.readAt,
			createdAt: notification.createdAt
		})
		.from(notification)
		.where(
			and(
				eq(notification.userId, userId),
				options.unreadOnly ? isNull(notification.readAt) : undefined
			)
		)
		.orderBy(desc(notification.id))
		.limit(options.limit ?? 500);
	return rows.map((r) => ({
		id: r.id,
		...noticeText(r.kind, r.params),
		href: r.href,
		read: r.readAt !== null,
		createdAt: r.createdAt
	}));
}

/** Marks some (or, with no ids, all) of a person's notifications read. Returns how many. */
export async function markRead(writer: typeof db | Tx, userId: string, ids?: number[]) {
	if (ids && !ids.length) return 0;
	const [res] = await writer
		.update(notification)
		.set({ readAt: new Date() })
		.where(
			and(
				eq(notification.userId, userId),
				isNull(notification.readAt),
				ids ? inArray(notification.id, ids) : undefined
			)
		);
	return res.affectedRows;
}

/** Opens one: marks it read and says where it leads. Someone else's is not found. */
export async function openNotification(userId: string, id: number) {
	const [row] = await db
		.select({ href: notification.href })
		.from(notification)
		.where(and(eq(notification.id, id), eq(notification.userId, userId)));
	if (!row) return null;
	await markRead(db, userId, [id]);
	return row.href ?? '/dashboard/notifications';
}

/** Notifications read more than `days` ago go, so the table does not grow for ever. */
export async function pruneRead(days = 90) {
	const before = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
	const [res] = await db.delete(notification).where(lt(notification.readAt, before));
	return res.affectedRows;
}
