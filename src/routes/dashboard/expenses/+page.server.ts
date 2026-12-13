import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { superValidate } from 'sveltekit-superforms';
import { zod4 } from 'sveltekit-superforms/adapters';
import { hasPermission, requirePermission } from '@nahu/admin-kit/server/permissions';
import { recordAudit } from '@nahu/admin-kit/server/audit';
import { localToday } from '@nahu/admin-kit/time';
import { db } from '$lib/server/db';
import { transactions } from '$lib/server/db/schema';
import { orgIdOf } from '$lib/server/tenant';
import { branchScope } from '$lib/server/scope';
import { hasFeature } from '$lib/server/features';
import { branchOptions, methodOptions } from '$lib/server/options';
import { addAttachment, datePresets } from '$lib/server/transactions';
import {
	editableExpense,
	expenseCategoryOptions,
	expenseList,
	expenseSummary,
	expenseValues,
	parseExpenseFilters,
	previousExpenseTotal
} from '$lib/server/expenses';
import { periodBuckets } from '$lib/server/reports';
import { staffOptions } from '$lib/server/reimbursements';
import { nameOf, notify } from '$lib/server/notify';
import { attemptForm, invalidForm } from '$lib/server/actions';
import { expenseSave, expenseVoid } from '$lib/schemas/expenses';
import { amountText, cents } from '$lib/money';
import { m } from '$lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

/** The payment method expenses were last paid with: the likeliest for the next one. */
async function lastMethod(orgId: number) {
	const [row] = await db
		.select({ id: transactions.paymentMethodId })
		.from(transactions)
		.where(
			and(
				eq(transactions.orgId, orgId),
				eq(transactions.purpose, 'expense'),
				isNotNull(transactions.paymentMethodId)
			)
		)
		.orderBy(desc(transactions.id))
		.limit(1);
	return row?.id ?? null;
}

export const load: PageServerLoad = async ({ locals, url }) => {
	const orgId = orgIdOf(locals);
	const today = localToday();
	const filters = parseExpenseFilters(url, today);
	const viewer = { scope: await branchScope(locals), userId: locals.user?.id };

	const [rows, previousTotal, categories, methods, allBranches, usual, staff] = await Promise.all([
		expenseList(orgId, filters, viewer),
		previousExpenseTotal(orgId, filters, viewer),
		expenseCategoryOptions(orgId),
		methodOptions(orgId),
		branchOptions(orgId),
		lastMethod(orgId),
		staffOptions(orgId)
	]);
	const branches = hasFeature(locals, 'branches') ? allBranches : [];
	const method = methods.find((x) => x.value === usual)?.value ?? methods[0]?.value ?? 0;

	const summary = expenseSummary(rows, filters);

	// Over time: days for up to two months, Ethiopian months beyond.
	const buckets = periodBuckets(filters.from, filters.to);
	const at = new Map(buckets.keys.map((k, i) => [k, i]));
	const spent = buckets.keys.map(() => 0);
	for (const r of rows) {
		const i = at.get(buckets.keyOf(r.occurredOn));
		if (i !== undefined && !r.voided) spent[i] += r.total;
	}

	const [form, voidForm] = await Promise.all([
		superValidate({ occurredOn: today, paymentMethodId: method }, zod4(expenseSave), {
			errors: false
		}),
		superValidate(zod4(expenseVoid))
	]);

	return {
		rows,
		filters,
		presets: datePresets(today),
		summary,
		previousTotal,
		overTime: { labels: buckets.labels, spent: spent.map(cents) },
		categories,
		methods,
		branches,
		staff,
		today,
		defaultMethod: method,
		form,
		voidForm,
		canManage: hasPermission(locals, 'expenses.manage'),
		isOwner: locals.isSuperAdmin
	};
};

export const actions: Actions = {
	/** Records a new expense (`id` 0), or corrects one. */
	save: async (event) => {
		requirePermission(event.locals, 'expenses.manage');
		const orgId = orgIdOf(event.locals);
		const form = await superValidate(event.request, zod4(expenseSave));
		if (!form.valid) return invalidForm(form);
		const { id, file, ...data } = form.data;

		return attemptForm(form, async () => {
			if (id) {
				const before = await editableExpense(orgId, id, event.locals.isSuperAdmin);
				const values = await expenseValues(orgId, data, id);
				await db.transaction(async (tx) => {
					await tx
						.update(transactions)
						.set({ ...values, updatedBy: event.locals.user?.id })
						.where(and(eq(transactions.id, id), eq(transactions.orgId, orgId)));
					await recordAudit(tx, event, {
						table: 'transactions',
						recordId: id,
						action: 'update',
						before,
						after: values
					});
				});
				return m.expenses_corrected();
			}

			const values = await expenseValues(orgId, data);
			await db.transaction(async (tx) => {
				const [row] = await tx
					.insert(transactions)
					.values({ ...values, orgId, createdBy: event.locals.user?.id })
					.$returningId();
				if (file) {
					await addAttachment(tx, {
						orgId,
						transactionId: row.id,
						file,
						userId: event.locals.user?.id
					});
				}
				await recordAudit(tx, event, {
					table: 'transactions',
					recordId: row.id,
					action: 'create',
					after: values
				});
				// Whoever paid it from their own pocket hears that it is owed to them.
				if (values.paidByUserId) {
					await notify(
						tx,
						orgId,
						[values.paidByUserId],
						{
							kind: 'reimbursement.owed',
							params: {
								amount: values.amount,
								what: values.description || values.party || '',
								by: await nameOf(tx, event.locals.user?.id)
							},
							href: null
						},
						event.locals.user?.id
					);
				}
			});
			return m.expenses_recorded({ amount: amountText(values.amount) });
		});
	},

	/** An expense entered by mistake stops counting; it stays on the list, struck through. */
	void: async (event) => {
		requirePermission(event.locals, 'expenses.manage');
		const orgId = orgIdOf(event.locals);
		const form = await superValidate(event.request, zod4(expenseVoid));
		if (!form.valid) return invalidForm(form);

		return attemptForm(form, async () => {
			const before = await editableExpense(orgId, form.data.id, event.locals.isSuperAdmin);
			const after = { status: 'void' as const, voidReason: form.data.reason };
			await db.transaction(async (tx) => {
				await tx
					.update(transactions)
					.set({ ...after, updatedBy: event.locals.user?.id })
					.where(eq(transactions.id, before.id));
				await recordAudit(tx, event, {
					table: 'transactions',
					recordId: before.id,
					action: 'update',
					before,
					after
				});
			});
			return m.sales_voided_done();
		});
	}
};
