/**
 * A record's history, read from the audit log: who made it, who changed what from what to what,
 * who voided it. Shown at the bottom of a transaction's, item's, customer's and supplier's page
 * (`$lib/components/History.svelte`).
 *
 * The log keeps only the fields that moved (`{ field: [before, after] }`); here they get their
 * names in the reader's language, and ids become names (a payment method, a branch, a category).
 * Only the business's own people's entries are read — the log itself has no business column.
 */
import { and, desc, eq, inArray, isNull, or } from 'drizzle-orm';
import { formatETB } from '@nahu/admin-kit/global';
import { db } from '$lib/server/db';
import {
	auditLog,
	branch,
	category,
	expenseCategory,
	paymentMethod,
	supplier,
	user
} from '$lib/server/db/schema';
import { ethiopianDay } from '$lib/format';
import { PURPOSE_LABELS } from '$lib/schemas/transactions';
import { m } from '$lib/paraglide/messages.js';

type Reader = Pick<typeof db, 'select'>;

/** The tables whose history a page shows: the names the audit log files them under. */
export type HistoryTable = 'transactions' | 'item' | 'customer' | 'supplier';

/** A field's name in the reader's language; one not listed is spelled out from its key. */
const FIELD_NAMES: Record<string, () => string> = {
	amount: m.sales_amount,
	occurredOn: m.common_date,
	direction: m.history_f_direction,
	paymentMethodId: m.sales_paid_by,
	purpose: m.sales_for,
	expenseCategoryId: m.expenses_category,
	receiptNumber: m.sales_receipt_invoice_no,
	reference: m.sales_tx_reference,
	party: m.history_f_party,
	description: m.common_note,
	withheld: m.tax_withheld,
	withholdingReceipt: m.tax_receipt,
	branchId: m.common_branch,
	supplierId: m.purchasing_col_supplier,
	customerId: m.history_f_customer,
	status: m.common_status,
	voidReason: m.history_f_void_reason,
	verifiedBy: m.history_f_verified_by,
	verifiedAt: m.history_f_verified_at,
	remittanceId: m.history_f_remittance,
	reimbursementId: m.history_f_reimbursement,
	paidByUserId: m.expenses_who_paid,
	transferId: m.history_f_transfer,
	name: m.common_name,
	phone: m.history_f_phone,
	email: m.history_f_email,
	address: m.history_f_address,
	tin: m.history_f_tin,
	categoryId: m.history_f_category,
	salePrice: m.history_f_sale_price,
	creditLimit: m.history_f_credit_limit,
	creditDays: m.history_f_credit_days,
	isActive: m.common_status,
	notes: m.common_note
};

/** "salePrice" → "Sale price", for a field no one named. */
const spelled = (key: string) =>
	key.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase());

type Lookups = {
	methods: Map<number, string>;
	branches: Map<number, string>;
	categories: Map<number, string>;
	expenseCategories: Map<number, string>;
	suppliers: Map<number, string>;
	people: Map<string, string>;
};

const MONEY = new Set(['amount', 'withheld', 'salePrice', 'creditLimit', 'openingBalance']);
const DAYS = new Set(['occurredOn']);

/** A value as a person reads it: a name for an id, a birr amount, a date, a word for a code. */
function shown(field: string, value: unknown, look: Lookups): string {
	if (value === null || value === undefined || value === '') return '—';
	if (typeof value === 'boolean') return value ? m.common_yes() : m.common_no();
	const id = Number(value);
	if (field === 'paymentMethodId') return look.methods.get(id) ?? `#${id}`;
	if (field === 'branchId') return look.branches.get(id) ?? `#${id}`;
	if (field === 'categoryId') return look.categories.get(id) ?? `#${id}`;
	if (field === 'expenseCategoryId') return look.expenseCategories.get(id) ?? `#${id}`;
	if (field === 'supplierId') return look.suppliers.get(id) ?? `#${id}`;
	if (field === 'paidByUserId' || field === 'verifiedBy')
		return look.people.get(String(value)) ?? '—';
	if (field === 'purpose') return PURPOSE_LABELS[String(value)] ?? String(value);
	if (field === 'direction') return value === 'in' ? m.history_in() : m.history_out();
	if (field.endsWith('Id') && Number.isFinite(id)) return `#${id}`;
	if (MONEY.has(field) && Number.isFinite(Number(value))) return formatETB(Number(value));
	if (DAYS.has(field) && /^\d{4}-\d{2}-\d{2}$/.test(String(value)))
		return ethiopianDay(String(value));
	if (typeof value === 'object') return JSON.stringify(value);
	return String(value);
}

/** The names behind the ids in `changes`, fetched once for all the entries. */
async function lookups(
	reader: Reader,
	orgId: number,
	changes: Record<string, [unknown, unknown]>[]
): Promise<Lookups> {
	const ids = (field: string) =>
		[
			...new Set(
				changes.flatMap((c) =>
					(c[field] ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0)
				)
			)
		] as number[];
	const people = [
		...new Set(
			changes.flatMap((c) => [...(c.paidByUserId ?? []), ...(c.verifiedBy ?? [])]).filter(Boolean)
		)
	] as string[];
	const pick = async <T extends { id: number; name: string }>(rows: Promise<T[]> | T[]) =>
		new Map((await rows).map((r) => [r.id, r.name]));
	const [methods, branches, categories, expenseCategories, suppliers, names] = await Promise.all([
		ids('paymentMethodId').length
			? pick(
					reader
						.select({ id: paymentMethod.id, name: paymentMethod.name })
						.from(paymentMethod)
						.where(
							and(eq(paymentMethod.orgId, orgId), inArray(paymentMethod.id, ids('paymentMethodId')))
						)
				)
			: new Map<number, string>(),
		ids('branchId').length
			? pick(
					reader
						.select({ id: branch.id, name: branch.name })
						.from(branch)
						.where(and(eq(branch.orgId, orgId), inArray(branch.id, ids('branchId'))))
				)
			: new Map<number, string>(),
		ids('categoryId').length
			? pick(
					reader
						.select({ id: category.id, name: category.name })
						.from(category)
						.where(and(eq(category.orgId, orgId), inArray(category.id, ids('categoryId'))))
				)
			: new Map<number, string>(),
		ids('expenseCategoryId').length
			? pick(
					reader
						.select({ id: expenseCategory.id, name: expenseCategory.name })
						.from(expenseCategory)
						.where(
							and(
								eq(expenseCategory.orgId, orgId),
								inArray(expenseCategory.id, ids('expenseCategoryId'))
							)
						)
				)
			: new Map<number, string>(),
		ids('supplierId').length
			? pick(
					reader
						.select({ id: supplier.id, name: supplier.name })
						.from(supplier)
						.where(and(eq(supplier.orgId, orgId), inArray(supplier.id, ids('supplierId'))))
				)
			: new Map<number, string>(),
		people.length
			? reader
					.select({ id: user.id, name: user.name })
					.from(user)
					.where(and(eq(user.orgId, orgId), inArray(user.id, people)))
			: []
	]);
	return {
		methods,
		branches,
		categories,
		expenseCategories,
		suppliers,
		people: new Map(names.map((p) => [p.id, p.name]))
	};
}

export type HistoryEntry = Awaited<ReturnType<typeof historyOf>>[number];

/** A record's history, newest first: who, when, what they did and which fields moved. */
export async function historyOf(
	orgId: number,
	table: HistoryTable,
	recordId: number,
	reader: Reader = db
) {
	const rows = await reader
		.select({
			id: auditLog.id,
			action: auditLog.action,
			changes: auditLog.changes,
			createdAt: auditLog.createdAt,
			who: user.name
		})
		.from(auditLog)
		.leftJoin(user, eq(user.id, auditLog.userId))
		.where(
			and(
				eq(auditLog.tableName, table),
				eq(auditLog.recordId, String(recordId)),
				// The business's own people; a write with nobody signed in (a seed, an import) too.
				or(eq(user.orgId, orgId), isNull(auditLog.userId))
			)
		)
		.orderBy(desc(auditLog.createdAt), desc(auditLog.id))
		.limit(200);

	const changes = rows.map((r) => (r.changes ?? {}) as Record<string, [unknown, unknown]>);
	const look = await lookups(reader, orgId, changes);
	return rows.map((r, i) => ({
		id: r.id,
		at: r.createdAt,
		who: r.who ?? m.history_system(),
		action: r.action,
		changes: Object.entries(changes[i])
			.filter(([, pair]) => Array.isArray(pair))
			.map(([field, [before, after]]) => ({
				field: (FIELD_NAMES[field] ?? (() => spelled(field)))(),
				before: shown(field, before, look),
				after: shown(field, after, look)
			}))
	}));
}
