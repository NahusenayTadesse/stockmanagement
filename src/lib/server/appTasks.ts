import { and, eq, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/mysql-core';
import type { MySqlTable } from 'drizzle-orm/mysql-core';
import { hasPermission } from '@nahu/admin-kit/server/permissions';
import { effectivePermissions } from '@nahu/admin-kit/access';
import { access } from '$lib/access';
import type { AppTask } from '@nahu/admin-kit/components/apps/AppOverview.svelte';
import { db } from '$lib/server/db';
import {
	location,
	posShift,
	purchaseOrder,
	quote,
	requisition,
	stockCount,
	stockDocument,
	transactions
} from '$lib/server/db/schema';
import { dashboardStats } from '$lib/server/stock/queries';
import { pendingApprovals } from '$lib/server/approvals';
import { creditSummary } from '$lib/server/credit';
import { methodBalances, overdrawn } from '$lib/server/balances';
import { withholdingOwed } from '$lib/server/taxOwed';
import { byPerson, owedToStaff } from '$lib/server/reimbursements';
import { localToday } from '@nahu/admin-kit/time';
import { hasFeature } from '$lib/server/features';
import { branchScope, scopeWhere, type Scope } from '$lib/server/scope';
import { orgIdOf } from '$lib/server/tenant';
import { m } from '$lib/paraglide/messages.js';

/**
 * What is waiting in each app, for its overview page (`AppOverview`) and for the counts on the
 * launcher's tiles. One place, so a tile's count and the app it opens cannot disagree.
 *
 * Each task is counted only for a viewer who may open the screen it links to, and within the
 * branches they may see — the same scoping the screen itself applies.
 */
export type AppTasks = Record<string, AppTask[]>;

/** The rows of `table` for this business, within `scope`, matching `where`. */
async function count(table: MySqlTable, orgColumn: SQL | undefined, where: (SQL | undefined)[]) {
	const [row] = await db
		.select({ n: sql<number>`COUNT(*)` })
		.from(table)
		.where(and(orgColumn, ...where));
	return Number(row?.n ?? 0);
}

const toLoc = alias(location, 'task_to_loc');

/** Transfers on the road, sent from or to the viewer's branches. */
async function inTransit(orgId: number, scope: Scope) {
	const [row] = await db
		.select({ n: sql<number>`COUNT(*)` })
		.from(stockDocument)
		.leftJoin(toLoc, eq(toLoc.id, stockDocument.toLocationId))
		.where(
			and(
				eq(stockDocument.orgId, orgId),
				eq(stockDocument.status, 'in_transit'),
				isNull(stockDocument.deletedAt),
				scopeWhere(scope, stockDocument.branchId, toLoc.branchId)
			)
		);
	return Number(row?.n ?? 0);
}

/** Leaves out the tasks with nothing in them: an overview lists only what needs someone. */
const some = (tasks: (AppTask | false)[]) =>
	tasks.filter((task): task is AppTask => task !== false && task.count !== 0);

export async function appTasks(locals: App.Locals, only?: string): Promise<AppTasks> {
	const orgId = orgIdOf(locals);
	const scope = await branchScope(locals);
	const can = (permission: string) => hasPermission(locals, permission);
	const wanted = (app: string) => !only || only === app;

	const stockView = can('stock.view') && (wanted('inventory') || wanted('purchasing'));
	const stats = stockView ? await dashboardStats(orgId, scope, db, { limit: 1, offset: 0 }) : null;
	// What customers owe: for a business that sells on credit, to a viewer who sees customers.
	const sells =
		can('customers.view') && hasFeature(locals, 'credit') && (wanted('sales') || wanted('money'));
	const credit = sells ? await creditSummary(orgId) : [];

	const tasks: AppTasks = {};

	if (wanted('sales')) {
		tasks.sales = some([
			can('sales.view') && {
				title: m.admin_task_quotes_open(),
				count: await count(quote, eq(quote.orgId, orgId), [
					inArray(quote.status, ['draft', 'sent']),
					scopeWhere(scope, quote.branchId)
				]),
				href: '/dashboard/sales/quotes'
			},
			can('pos.manage') && {
				title: m.admin_task_shifts_open(),
				count: await count(posShift, eq(posShift.orgId, orgId), [
					eq(posShift.status, 'open'),
					scopeWhere(scope, posShift.branchId)
				]),
				href: '/dashboard/pos/shifts'
			},
			sells && {
				title: m.admin_task_over_limit(),
				count: credit.filter((c) => c.overLimit).length,
				href: '/dashboard/customers/credit',
				tone: 'warning'
			}
		]);
	}

	if (wanted('inventory')) {
		tasks.inventory = some([
			stats !== null && {
				title: m.admin_home_expired(),
				count: stats.expiredCount,
				href: '/dashboard/stock/expiry?status=expired',
				tone: 'danger'
			},
			stats !== null && {
				title: m.admin_task_expiring(),
				count: stats.expiringSoonCount,
				href: '/dashboard/stock/expiry?status=soon',
				tone: 'warning'
			},
			stats !== null &&
				hasFeature(locals, 'reorder') && {
					title: m.admin_home_low(),
					count: stats.lowStockCount,
					href: '/dashboard/stock/low',
					tone: 'warning'
				},
			stats !== null && {
				title: m.admin_home_in_transit(),
				count: await inTransit(orgId, scope),
				href: '/dashboard/stock/transfers'
			},
			// Goods sold though the system showed too few: someone who posts adjustments looks them over.
			can('stock.post') && {
				title: m.admin_task_added_at_sale(),
				count: await count(stockDocument, eq(stockDocument.orgId, orgId), [
					isNotNull(stockDocument.forSaleId),
					eq(stockDocument.status, 'posted'),
					isNull(stockDocument.checkedAt),
					scopeWhere(scope, stockDocument.branchId)
				]),
				href: '/dashboard/stock/added-at-sale',
				tone: 'warning'
			},
			stats !== null && {
				title: m.admin_task_drafts(),
				count: stats.draftCount,
				href: '/dashboard/stock/documents?status=draft'
			},
			can('requisitions.view') && {
				title: m.admin_task_requisitions(),
				count: await count(requisition, eq(requisition.orgId, orgId), [
					eq(requisition.status, 'submitted'),
					scopeWhere(scope, requisition.branchId)
				]),
				href: '/dashboard/requisitions'
			},
			stats !== null && {
				title: m.admin_task_counts_open(),
				count: await count(stockCount, eq(stockCount.orgId, orgId), [
					eq(stockCount.status, 'open'),
					scopeWhere(scope, stockCount.branchId)
				]),
				href: '/dashboard/stock/counts'
			}
		]);
	}

	if (wanted('purchasing')) {
		tasks.purchasing = some([
			can('purchasing.view') &&
				stats !== null &&
				hasFeature(locals, 'reorder') && {
					title: m.admin_task_reorder(),
					count: stats.lowStockCount,
					href: '/dashboard/purchasing/reorder',
					tone: 'warning'
				},
			can('purchasing.view') && {
				title: m.admin_task_orders_open(),
				count: await count(purchaseOrder, eq(purchaseOrder.orgId, orgId), [
					inArray(purchaseOrder.status, ['ordered', 'partially_received']),
					scopeWhere(scope, purchaseOrder.branchId)
				]),
				href: '/dashboard/purchasing'
			}
		]);
	}

	if (wanted('money')) {
		tasks.money = some([
			// Whoever checks receipts goes straight to them; the others see the list.
			can('transactions.verify') && {
				title: m.admin_task_receipts(),
				count: await count(transactions, eq(transactions.orgId, orgId), [
					eq(transactions.status, 'recorded'),
					scopeWhere(scope, transactions.branchId)
				]),
				href: '/dashboard/transactions/verify'
			},
			!can('transactions.verify') &&
				can('transactions.view') && {
					title: m.admin_task_unverified(),
					count: await count(transactions, eq(transactions.orgId, orgId), [
						eq(transactions.status, 'recorded'),
						scopeWhere(scope, transactions.branchId)
					]),
					href: '/dashboard/transactions?status=recorded'
				},
			sells && {
				title: m.admin_home_overdue(),
				count: credit.filter((c) => c.overdue > 0).length,
				href: '/dashboard/customers/credit?overdue=1',
				tone: 'warning'
			},
			// Withholding kept back from suppliers is the tax office's money until it is paid on.
			can('transactions.view') &&
				hasFeature(locals, 'money') && {
					title: m.tax_task_withholding(),
					count: (await withholdingOwed(orgId)).length,
					href: '/dashboard/tax'
				},
			// Staff who paid expenses themselves, waiting to be paid back.
			can('expenses.view') &&
				hasFeature(locals, 'expenses') && {
					title: m.reimburse_task(),
					count: byPerson(await owedToStaff(orgId)).length,
					href: '/dashboard/expenses/owed'
				},
			// A method below zero: money recorded leaving that was never recorded arriving.
			can('transactions.view') &&
				hasFeature(locals, 'money') && {
					title: m.balances_task_overdrawn(),
					count: overdrawn(await methodBalances(orgId, localToday())).length,
					href: '/dashboard/balances',
					tone: 'warning'
				}
		]);
	}

	if (wanted('approvals')) {
		tasks.approvals = some([
			can('approvals.view') && {
				title: m.admin_home_approvals(),
				count: await pendingApprovals(orgId),
				href: '/dashboard/approvals',
				tone: 'warning'
			}
		]);
	}

	// A task whose screen is closed to the viewer — by a permission, or by a feature the business
	// turned off (counts, transfers, proformas) — is not theirs to see.
	const perms = effectivePermissions(access, locals.permList, locals.isSuperAdmin);
	for (const app of Object.keys(tasks)) {
		tasks[app] = tasks[app].filter((task) => access.canVisit(task.href, perms, locals.features));
	}
	return tasks;
}

/**
 * The launcher's count for each app: what is late, short or waiting on a decision — the tasks with
 * a tone. Routine work in progress (drafts, open orders) is on the app's own page, not on its tile,
 * or every tile would carry a number and none would stand out.
 */
export function appBadges(tasks: AppTasks): Record<string, number> {
	return Object.fromEntries(
		Object.entries(tasks).map(([app, list]) => [
			app,
			list
				.filter((task) => task.tone === 'warning' || task.tone === 'danger')
				.reduce((sum, task) => sum + (task.count ?? 0), 0)
		])
	);
}
