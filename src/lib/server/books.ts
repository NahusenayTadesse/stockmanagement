/**
 * Closing the books (Settings → Close the books). Once a month's VAT is filed or its profit
 * reported, it should stay as it was: nothing dated on or before `organization.booksClosedUntil` —
 * money in or out, a stock document, a void — is recorded, changed or voided. Reopening is moving
 * the day back, by whoever may close (`books.close`), and is audited like closing.
 *
 * Today is never closed: the last day that can be closed is yesterday, so a sale at the till
 * always goes through.
 */
import { and, eq, inArray, isNull, lte, sql } from 'drizzle-orm';
import { recordAudit, type AuditRequest } from '@nahu/admin-kit/server/audit';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { closedReason, closedUntil } from '$lib/server/closedBooks';

export { closedReason, closedUntil };
import { ethiopianRange, formatEthiopianDate, getEthiopianYearMonth } from '@nahu/admin-kit/global';
import { db } from '$lib/server/db';
import { approvalRequest, organization, stockDocument, transactions } from '$lib/server/db/schema';
import type { Tx } from '$lib/server/stock/ledger';
import { dayNoon, ethiopianDay } from '$lib/format';
import { m } from '$lib/paraglide/messages.js';

type Reader = Pick<typeof db, 'select'>;

/** Refuses a write dated in a closed month, under `field` on the form. */
export async function assertOpen(
	orgId: number,
	day: string,
	reader: Reader = db,
	field: string | null = null
) {
	const reason = await closedReason(orgId, day, reader);
	if (reason) throw new WriteRefused(field, reason);
}

/** A Gregorian day from the Ethiopian calendar's `{ year, month, day }`. */
const gregorianDay = (g: { year: number; month: number; day: number }) =>
	`${g.year}-${String(g.month).padStart(2, '0')}-${String(g.day).padStart(2, '0')}`;

/**
 * The months that can be closed, newest first: each ends on its last day (Ethiopian calendar),
 * and the month we are in is not one of them.
 */
export function closableMonths(today: string, count = 12) {
	const now = getEthiopianYearMonth(dayNoon(today));
	if (!now) return [];
	let { year, month } = now;
	const months: { value: string; name: string }[] = [];
	for (let i = 0; i < count; i++) {
		month -= 1;
		if (month < 1) {
			month = 12;
			year -= 1;
		}
		const end = gregorianDay(ethiopianRange(month, year).endDate);
		if (end >= today) continue;
		// "30 ጥቅምት 2019" → "ጥቅምት 2019".
		const name = formatEthiopianDate(dayNoon(end)).split(' ').slice(1).join(' ');
		months.push({ value: end, name });
	}
	return months;
}

/**
 * What is still unfinished on or before `until` — worth a look before closing: payments nobody
 * checked, drafts never posted, decisions still waiting.
 */
export async function openWork(orgId: number, until: string, reader: Reader = db) {
	const count = sql<number>`COUNT(*)`;
	const [[unchecked], [drafts], [waiting]] = await Promise.all([
		reader
			.select({ n: count })
			.from(transactions)
			.where(
				and(
					eq(transactions.orgId, orgId),
					eq(transactions.status, 'recorded'),
					isNull(transactions.deletedAt),
					lte(transactions.occurredOn, until)
				)
			),
		reader
			.select({ n: count })
			.from(stockDocument)
			.where(
				and(
					eq(stockDocument.orgId, orgId),
					eq(stockDocument.status, 'draft'),
					isNull(stockDocument.deletedAt),
					lte(stockDocument.docDate, until)
				)
			),
		reader
			.select({ n: count })
			.from(approvalRequest)
			.where(and(eq(approvalRequest.orgId, orgId), inArray(approvalRequest.status, ['pending'])))
	]);
	return {
		unchecked: Number(unchecked.n),
		drafts: Number(drafts.n),
		waiting: Number(waiting.n)
	};
}

/**
 * Closes the books up to and including `until` (or reopens them all, with null). Moving the day
 * back reopens the months after it. Audited on the organization.
 */
export async function setClosedUntil(
	tx: Tx,
	event: AuditRequest,
	input: { orgId: number; until: string | null; today: string }
) {
	if (input.until && input.until >= input.today) {
		throw new WriteRefused('until', m.books_err_today());
	}
	const [before] = await tx
		.select({ booksClosedUntil: organization.booksClosedUntil })
		.from(organization)
		.where(eq(organization.id, input.orgId))
		.for('update');
	const after = { booksClosedUntil: input.until };
	await tx.update(organization).set(after).where(eq(organization.id, input.orgId));
	await recordAudit(tx, event, {
		table: 'organization',
		recordId: input.orgId,
		action: 'update',
		before,
		after
	});
	return before?.booksClosedUntil ?? null;
}
