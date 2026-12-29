/**
 * Removing a sale that should never have been made: the goods go back on the shelf, the money
 * taken for it stops counting, and the sale itself stays on the books, marked removed — nothing
 * is deleted, so the numbers have no gaps and the audit trail shows who did it and why.
 *
 * It is the ordinary return, all of it, posted at once (`createReturn` + `postDocument`): stock
 * comes back into the lot it left from at what it cost, a credit sale lowers what the customer
 * owes, and the sales person's commission is taken back, all by the code that already does that
 * for a return. Its payments are voided like any mistaken payment.
 *
 * Used by the Quick store's Sales tab, the sales list and the sale's own page.
 */
import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import { localToday } from '@nahu/admin-kit/time';
import { recordAudit } from '@nahu/admin-kit/server/audit';
import { hasPermission } from '@nahu/admin-kit/server/permissions';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import type { RequestEvent } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import { orgIdOf } from '$lib/server/tenant';
import { stockDocument, transactions } from '$lib/server/db/schema';
import { createReturn, ReturnError } from '$lib/server/returns';
import { voidBlocker } from '$lib/server/voidRules';
import { closedReason } from '$lib/server/closedBooks';
import { postDocument, StockError, type Tx } from '$lib/server/stock/post';
import { m } from '$lib/paraglide/messages.js';

/** What a removal's return is marked with, so lists can tell it from a return of some of a sale. */
export const REMOVED_NOTE = 'Sale removed';

/** True for sales that have been removed: a posted removal points at them. */
export const removedSale = (saleId: typeof stockDocument.id) =>
	sql<boolean>`EXISTS (SELECT 1 FROM ${stockDocument} AS return_doc
		WHERE return_doc.return_of_id = ${saleId} AND return_doc.status = 'posted'
			AND return_doc.note LIKE ${`${REMOVED_NOTE}%`})`;

export type RemovalActor = {
	orgId: number;
	userId: string;
	audit: (tx: Tx, entry: Parameters<typeof recordAudit>[2]) => Promise<unknown>;
	/** Only a sale this person made, today: a seller's undo, not a manager's removal. */
	onlyOwnToday?: boolean;
};

export async function removeSale(tx: Tx, actor: RemovalActor, saleId: number, reason: string) {
	const { orgId, userId } = actor;
	const why = reason.trim();
	if (why.length < 3) throw new StockError(m.sale_remove_say_why());

	const [sale] = await tx
		.select()
		.from(stockDocument)
		.where(and(eq(stockDocument.id, saleId), eq(stockDocument.orgId, orgId)))
		.for('update');
	if (!sale || sale.type !== 'issue' || sale.status !== 'posted') {
		throw new StockError(m.sale_remove_not_sale());
	}
	if (actor.onlyOwnToday && (sale.createdBy !== userId || sale.docDate !== localToday())) {
		throw new StockError(m.sale_remove_own_only());
	}
	// A receipt printed by the fiscal machine, or an invoice the tax office has: a return is the
	// right way to undo those, with the paperwork it needs.
	if (
		sale.fiscalStatus === 'printed' ||
		['submitted', 'accepted'].includes(sale.einvoiceStatus ?? '')
	) {
		throw new StockError(m.sale_remove_fiscal());
	}
	const today = localToday();
	const closed = await closedReason(orgId, sale.docDate, tx);
	if (closed) throw new StockError(closed);

	const payments = await tx
		.select()
		.from(transactions)
		.where(
			and(
				eq(transactions.orgId, orgId),
				sql`(${transactions.documentId} = ${sale.id} OR ${transactions.id} = ${sale.transactionId ?? 0})`,
				ne(transactions.status, 'void'),
				isNull(transactions.deletedAt)
			)
		)
		.for('update');
	for (const p of payments) {
		// Checked by someone, or already paid on to the tax office: undone from its own page.
		if (p.status === 'verified' || voidBlocker(p)) throw new StockError(m.sale_remove_checked());
	}

	let returnId: number;
	try {
		returnId = await createReturn(tx, { orgId, documentId: sale.id, date: today, userId });
	} catch (err) {
		if (err instanceof ReturnError) throw new StockError(err.message);
		throw err;
	}
	await tx
		.update(stockDocument)
		.set({ note: `${REMOVED_NOTE}: ${why}` })
		.where(eq(stockDocument.id, returnId));
	await postDocument(tx, { orgId, documentId: returnId, userId, today, approved: true });

	for (const p of payments) {
		await tx
			.update(transactions)
			.set({ status: 'void', voidReason: `${REMOVED_NOTE}: ${why}`, updatedBy: userId })
			.where(eq(transactions.id, p.id));
		await actor.audit(tx, {
			table: 'transactions',
			recordId: p.id,
			action: 'update',
			before: { status: p.status },
			after: { status: 'void', voidReason: why }
		});
	}
	await actor.audit(tx, {
		table: 'stock_document',
		recordId: sale.id,
		action: 'update',
		before: { removed: false },
		after: { removed: true, reason: why, returnId }
	});
	return { returnId };
}

/** Whether this person may take a sale back: it moves stock and voids its payments. */
export const mayRemoveSale = (locals: App.Locals) =>
	mayRemoveAny(locals) || hasPermission(locals, 'sales.remove');

/** Whether this person may take back anyone's sale, of any day: stock and money rights both. */
export const mayRemoveAny = (locals: App.Locals) =>
	hasPermission(locals, 'stock.post') && hasPermission(locals, 'transactions.manage');

/** Removes a sale for the person making the request, in one transaction. */
export async function removeSaleFor(event: RequestEvent, saleId: number, reason: string) {
	if (!mayRemoveSale(event.locals)) throw new WriteRefused(null, m.sale_remove_failed());
	const actor: RemovalActor = {
		orgId: orgIdOf(event.locals),
		userId: event.locals.user!.id,
		audit: (tx, entry) => recordAudit(tx, event, entry),
		onlyOwnToday: !mayRemoveAny(event.locals)
	};
	return db.transaction((tx) => removeSale(tx, actor, saleId, reason));
}
