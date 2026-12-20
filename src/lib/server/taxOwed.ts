/**
 * Tax owed to the tax office, and paying it.
 *
 * - **Withholding we kept back** from suppliers (`transactions.withheld` on money out) is the tax
 *   office's money from the day it was withheld. Paying it on is one tax payment (`purpose` tax,
 *   `taxKind` withholding) covering the rows ticked; each row then points at it (`remittanceId`).
 *   Voiding the payment puts them back on the owed list.
 * - **VAT and TOT** are owed month by month (Ethiopian months): VAT on sales less VAT on
 *   deliveries, from the posted registers; TOT on sales. A payment names the month it is for
 *   (`taxMonth`), so each month shows what is left to pay.
 *
 * Neither is an expense: withholding was part of what the goods cost, and VAT was collected from
 * customers. Tax payments stay out of the profit, and out of the money report's income and
 * spending only by their purpose.
 */
import { and, asc, desc, eq, gt, inArray, isNull, ne, sql } from 'drizzle-orm';
import { recordAudit, type AuditRequest } from '@nahu/admin-kit/server/audit';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { ethiopianRange, formatEthiopianDate, getEthiopianYearMonth } from '@nahu/admin-kit/global';
import { db } from '$lib/server/db';
import {
	customer,
	paymentMethod,
	salesPerson,
	supplier,
	transactions
} from '$lib/server/db/schema';
import type { Tx } from '$lib/server/stock/ledger';
import { checkTransaction } from '$lib/server/transactions';
import { vatRegisters } from '$lib/server/reports';
import { cents } from '$lib/money';
import { dayNoon } from '$lib/format';
import { m } from '$lib/paraglide/messages.js';

type Reader = Pick<typeof db, 'select'>;

/**
 * Withholding kept back from suppliers (and from commission paid to outsiders) and not yet paid on
 * to the tax office, oldest first.
 */
export async function withholdingOwed(orgId: number, reader: Reader = db) {
	return (
		reader
			.select({
				id: transactions.id,
				occurredOn: transactions.occurredOn,
				party: sql<string>`COALESCE(${supplier.name}, ${customer.name}, ${transactions.party}, '—')`,
				tin: sql<string | null>`COALESCE(${supplier.tin}, ${customer.tin}, ${salesPerson.tin})`,
				amount: transactions.amount,
				withheld: transactions.withheld,
				receipt: transactions.withholdingReceipt
			})
			.from(transactions)
			.leftJoin(supplier, eq(supplier.id, transactions.supplierId))
			.leftJoin(customer, eq(customer.id, transactions.customerId))
			// Commission paid to an outsider, with tax kept back from it.
			.leftJoin(salesPerson, eq(salesPerson.id, transactions.salesPersonId))
			.where(
				and(
					eq(transactions.orgId, orgId),
					eq(transactions.direction, 'out'),
					gt(transactions.withheld, 0),
					ne(transactions.status, 'void'),
					isNull(transactions.deletedAt),
					isNull(transactions.remittanceId)
				)
			)
			.orderBy(asc(transactions.occurredOn), asc(transactions.id))
	);
}

/** An Ethiopian month's key, `2019-04`, for the day it contains. */
export function taxMonthOf(day: string) {
	const e = getEthiopianYearMonth(dayNoon(day))!;
	return `${e.year}-${String(e.month).padStart(2, '0')}`;
}

const gregorianDay = (g: { year: number; month: number; day: number }) =>
	`${g.year}-${String(g.month).padStart(2, '0')}-${String(g.day).padStart(2, '0')}`;

/** The first and last Gregorian days of an Ethiopian month key. */
export function monthRange(key: string) {
	const [year, month] = key.split('-').map(Number);
	const r = ethiopianRange(month, year);
	return { from: gregorianDay(r.startDate), to: gregorianDay(r.endDate) };
}

/** An Ethiopian month key written out: "ታኅሣሥ 2019". */
export function monthName(key: string) {
	return formatEthiopianDate(dayNoon(monthRange(key).from))
		.split(' ')
		.slice(1)
		.join(' ');
}

/**
 * VAT and TOT for each of the last `count` Ethiopian months up to `today`'s, newest first: what
 * the registers say is owed, what was paid for that month, and what is left.
 */
export async function vatByMonth(orgId: number, today: string, count = 12, reader: Reader = db) {
	const keys: string[] = [];
	let [year, month] = taxMonthOf(today).split('-').map(Number);
	for (let i = 0; i < count; i++) {
		keys.push(`${year}-${String(month).padStart(2, '0')}`);
		month -= 1;
		if (month < 1) {
			month = 12;
			year -= 1;
		}
	}
	const from = monthRange(keys[keys.length - 1]).from;
	// Pagume belongs to no month here: it counts with Nehase, the month it follows.
	const registers = await vatRegisters(orgId, { from, to: today, branchId: 0 });
	const months = new Map(
		keys.map((k) => [k, { output: 0, input: 0, tot: 0, vatPaid: 0, totPaid: 0 }])
	);
	for (const r of registers.sales) {
		const mo = months.get(taxMonthOf(r.docDate));
		if (mo) {
			mo.output += r.vat;
			mo.tot += r.tot;
		}
	}
	for (const r of registers.purchases) {
		const mo = months.get(taxMonthOf(r.docDate));
		if (mo) mo.input += r.vat;
	}

	const paid = await reader
		.select({
			taxKind: transactions.taxKind,
			taxMonth: transactions.taxMonth,
			amount: sql<string>`SUM(${transactions.amount})`
		})
		.from(transactions)
		.where(
			and(
				eq(transactions.orgId, orgId),
				eq(transactions.purpose, 'tax'),
				inArray(transactions.taxKind, ['vat', 'tot']),
				inArray(transactions.taxMonth, keys),
				ne(transactions.status, 'void'),
				isNull(transactions.deletedAt)
			)
		)
		.groupBy(transactions.taxKind, transactions.taxMonth);
	for (const p of paid) {
		const mo = months.get(p.taxMonth ?? '');
		if (!mo) continue;
		if (p.taxKind === 'vat') mo.vatPaid += Number(p.amount);
		else mo.totPaid += Number(p.amount);
	}

	return keys.map((key) => {
		const mo = months.get(key)!;
		// VAT paid on deliveries beyond VAT on sales is carried forward, not refunded: nothing owed.
		const vatPayable = cents(Math.max(0, mo.output - mo.input));
		const totPayable = cents(mo.tot);
		return {
			key,
			name: monthName(key),
			...monthRange(key),
			output: cents(mo.output),
			input: cents(mo.input),
			vatPayable,
			vatPaid: cents(mo.vatPaid),
			vatLeft: cents(Math.max(0, vatPayable - mo.vatPaid)),
			tot: totPayable,
			totPaid: cents(mo.totPaid),
			totLeft: cents(Math.max(0, totPayable - mo.totPaid)),
			current: key === keys[0]
		};
	});
}

/** Tax payments, newest first. */
export async function taxPayments(orgId: number, reader: Reader = db) {
	return reader
		.select({
			id: transactions.id,
			occurredOn: transactions.occurredOn,
			taxKind: transactions.taxKind,
			taxMonth: transactions.taxMonth,
			amount: transactions.amount,
			method: paymentMethod.name,
			reference: transactions.reference,
			status: transactions.status
		})
		.from(transactions)
		.leftJoin(paymentMethod, eq(paymentMethod.id, transactions.paymentMethodId))
		.where(
			and(
				eq(transactions.orgId, orgId),
				eq(transactions.purpose, 'tax'),
				isNull(transactions.deletedAt)
			)
		)
		.orderBy(desc(transactions.occurredOn), desc(transactions.id))
		.limit(200);
}

type Payment = { methodId: number; occurredOn: string; reference: string; branchId?: number };

/** Records one tax payment out of `methodId`, after every check a transaction gets. */
async function taxPayment(
	tx: Tx,
	event: AuditRequest,
	orgId: number,
	input: Payment & {
		amount: number;
		taxKind: 'withholding' | 'vat' | 'tot';
		taxMonth: string | null;
		description: string;
	}
) {
	const checked = await checkTransaction(
		{
			direction: 'out',
			amount: input.amount,
			occurredOn: input.occurredOn,
			paymentMethodId: input.methodId,
			purpose: 'tax',
			reference: input.reference,
			description: input.description,
			party: m.tax_office(),
			branchId: input.branchId ?? 0
		},
		orgId,
		undefined,
		tx
	);
	if (!checked.paymentMethodId) throw new WriteRefused('methodId', m.sales_err_choose_method());
	const values = {
		...checked,
		purpose: 'tax' as const,
		taxKind: input.taxKind,
		taxMonth: input.taxMonth,
		orgId,
		createdBy: event.locals.user?.id ?? null
	};
	const [row] = await tx.insert(transactions).values(values).$returningId();
	await recordAudit(tx, event, {
		table: 'transactions',
		recordId: row.id,
		action: 'create',
		after: values
	});
	return row.id;
}

/**
 * Pays the withholding on the ticked rows to the tax office, as one payment of their total.
 * Rows already paid on, voided, or not this business's are refused.
 */
export async function payWithholding(
	tx: Tx,
	event: AuditRequest,
	orgId: number,
	input: Payment & { ids: number[] }
) {
	if (!input.ids.length) throw new WriteRefused(null, m.tax_pick_rows());
	const rows = await tx
		.select()
		.from(transactions)
		.where(and(eq(transactions.orgId, orgId), inArray(transactions.id, input.ids)))
		.for('update');
	const owed = rows.filter(
		(r) =>
			r.direction === 'out' &&
			r.withheld > 0 &&
			r.status !== 'void' &&
			!r.deletedAt &&
			r.remittanceId === null
	);
	if (owed.length !== input.ids.length) throw new WriteRefused(null, m.tax_rows_changed());
	const amount = cents(owed.reduce((s, r) => s + r.withheld, 0));
	const months = [...new Set(owed.map((r) => taxMonthOf(r.occurredOn)))].sort();
	const id = await taxPayment(tx, event, orgId, {
		...input,
		amount,
		taxKind: 'withholding',
		// One month when they all fall in one; the latest otherwise.
		taxMonth: months[months.length - 1],
		description: m.tax_withholding_description({ count: owed.length }).slice(0, 255)
	});
	await tx
		.update(transactions)
		.set({ remittanceId: id })
		.where(inArray(transactions.id, input.ids));
	for (const r of owed) {
		await recordAudit(tx, event, {
			table: 'transactions',
			recordId: r.id,
			action: 'update',
			before: r,
			after: { remittanceId: id }
		});
	}
	return { id, amount, count: owed.length };
}

/** A VAT or TOT payment for one Ethiopian month. */
export async function payMonthTax(
	tx: Tx,
	event: AuditRequest,
	orgId: number,
	input: Payment & { taxKind: 'vat' | 'tot'; taxMonth: string; amount: number }
) {
	if (!/^\d{4}-\d{2}$/.test(input.taxMonth)) throw new WriteRefused('taxMonth', m.tax_pick_month());
	const description =
		input.taxKind === 'vat'
			? m.tax_vat_description({ month: input.taxMonth })
			: m.tax_tot_description({ month: input.taxMonth });
	return taxPayment(tx, event, orgId, { ...input, description });
}

/** Withholding paid on by a tax payment that was voided goes back on the owed list. */
export async function releaseRemittance(tx: Tx, event: AuditRequest, paymentId: number) {
	const rows = await tx
		.select({ id: transactions.id })
		.from(transactions)
		.where(eq(transactions.remittanceId, paymentId));
	if (!rows.length) return 0;
	await tx
		.update(transactions)
		.set({ remittanceId: null })
		.where(eq(transactions.remittanceId, paymentId));
	for (const r of rows) {
		await recordAudit(tx, event, {
			table: 'transactions',
			recordId: r.id,
			action: 'update',
			before: { remittanceId: paymentId },
			after: { remittanceId: null }
		});
	}
	return rows.length;
}
