/**
 * Correcting a sale already made: the items, quantities, prices, customer, payment, note and
 * date. Nothing is changed in place. The old sale is taken back the way a removal does it (stock
 * returns at cost, its payment is voided, commission is taken back) and a corrected sale is
 * recorded in its place by the ordinary checkout, so the prices, tax, credit limit, stock and
 * commission follow the same rules as any sale. Both stay on the books and the audit trail says
 * who did it and why.
 *
 * Used by the Quick store's Sales tab, the sales list and the sale's own page.
 */
import { and, asc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { localToday } from '@nahu/admin-kit/time';
import { recordAudit } from '@nahu/admin-kit/server/audit';
import { hasPermission } from '@nahu/admin-kit/server/permissions';
import type { RequestEvent } from '@sveltejs/kit';
import { db } from '$lib/server/db';
import {
	customer,
	item,
	organization,
	paymentMethod,
	saleShare,
	uom,
	stockDocument,
	stockDocumentLine,
	transactionAttachment,
	transactions
} from '$lib/server/db/schema';
import { orgIdOf } from '$lib/server/tenant';
import { closedReason } from '$lib/server/closedBooks';
import { checkout } from '$lib/server/pos';
import { priceTable } from '$lib/server/pricing';
import { documentTotals } from '$lib/server/tax';
import { discountRefusal } from '$lib/server/quick';
import { removeSale, REMOVED_NOTE } from '$lib/server/saleRemoval';
import { StockError, type Tx } from '$lib/server/stock/post';
import { cents } from '$lib/money';
import { checkDiscount } from '$lib/quick';
import type { SaleEditInput } from '$lib/schemas/saleEdit';
import { sellingCatalogue } from '$lib/server/catalogue';
import { hasFeature } from '$lib/server/features';
import { requireBranch } from '$lib/server/scope';
import { afterSale } from '$lib/server/afterSale';
import { json } from '@sveltejs/kit';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { saleEditSchema } from '$lib/schemas/saleEdit';
import { m } from '$lib/paraglide/messages.js';

type Reader = Pick<typeof db, 'select'>;

/** Whether this person may correct a sale. */
export const mayEditSale = (locals: App.Locals) => hasPermission(locals, 'sales.edit');

/** What a sale looks like to the correction dialog, or why it cannot be corrected. */
export async function saleForEdit(orgId: number, saleId: number, reader: Reader = db) {
	const [sale] = await reader
		.select()
		.from(stockDocument)
		.where(and(eq(stockDocument.id, saleId), eq(stockDocument.orgId, orgId)));
	if (!sale || sale.type !== 'issue' || sale.status !== 'posted') {
		return { ok: false, blocked: m.sale_edit_not_sale() } as const;
	}
	const [removed] = await reader
		.select({ id: stockDocument.id })
		.from(stockDocument)
		.where(
			and(
				eq(stockDocument.returnOfId, saleId),
				eq(stockDocument.status, 'posted'),
				sql`${stockDocument.note} LIKE ${`${REMOVED_NOTE}%`}`
			)
		);
	if (removed) return { ok: false, blocked: m.sale_edit_removed() } as const;
	if (sale.shiftId) return { ok: false, blocked: m.sale_edit_till() } as const;
	const [returned] = await reader
		.select({ id: stockDocument.id })
		.from(stockDocument)
		.where(
			and(
				eq(stockDocument.returnOfId, saleId),
				eq(stockDocument.status, 'posted'),
				isNull(stockDocument.deletedAt)
			)
		);
	if (returned) return { ok: false, blocked: m.sale_edit_returned() } as const;

	const lines = await reader
		.select({
			itemId: stockDocumentLine.itemId,
			uomId: stockDocumentLine.uomId,
			quantity: stockDocumentLine.quantity,
			unitPrice: stockDocumentLine.unitPrice,
			lotId: stockDocumentLine.lotId,
			serials: stockDocumentLine.serials,
			name: item.name,
			trackSerials: item.trackSerials,
			trackLots: item.trackLots,
			trackExpiry: item.trackExpiry
		})
		.from(stockDocumentLine)
		.innerJoin(item, eq(item.id, stockDocumentLine.itemId))
		.where(and(eq(stockDocumentLine.documentId, saleId), isNull(stockDocumentLine.deletedAt)))
		.orderBy(asc(stockDocumentLine.id));
	const tracked = lines.find(
		(l) => l.trackSerials || l.trackLots || l.trackExpiry || l.lotId || l.serials
	);
	if (tracked) return { ok: false, blocked: m.sale_edit_tracked({ item: tracked.name }) } as const;

	const payments = await reader
		.select()
		.from(transactions)
		.where(
			and(
				eq(transactions.orgId, orgId),
				sql`(${transactions.documentId} = ${saleId} OR ${transactions.id} = ${sale.transactionId ?? 0})`,
				ne(transactions.status, 'void'),
				isNull(transactions.deletedAt)
			)
		);
	if (payments.length > 1 || payments.some((p) => p.purpose !== 'sale')) {
		return { ok: false, blocked: m.sale_edit_payments() } as const;
	}
	const totals = await documentTotals(orgId, saleId, reader);
	const shares = await reader.select().from(saleShare).where(eq(saleShare.documentId, saleId));
	return {
		ok: true,
		sale,
		lines,
		payment: payments[0] ?? null,
		gross: totals?.gross ?? 0,
		shares
	} as const;
}

export type EditActor = {
	orgId: number;
	userId: string;
	can: (permission: string) => boolean;
	audit: (tx: Tx, entry: Parameters<typeof recordAudit>[2]) => Promise<unknown>;
	/** The sale was already made, so what the shelf lacks on paper is brought in (the Quick store). */
	addMissing?: boolean;
};

/** Takes the sale back and records the corrected one in its place, in the caller's transaction. */
export async function editSale(tx: Tx, actor: EditActor, input: SaleEditInput) {
	const { orgId, userId } = actor;
	const found = await saleForEdit(orgId, input.saleId, tx);
	if (!found.ok) throw new StockError(found.blocked);
	const { sale, payment } = found;

	if (input.date > localToday()) throw new StockError(m.sale_edit_future());
	const closed = await closedReason(orgId, input.date, tx);
	if (closed) throw new StockError(closed);
	const lines = input.lines.filter((l) => l.quantity > 0);
	if (!lines.length) throw new StockError(m.sale_edit_no_lines());
	if (!input.paidInFull && !input.methodId && input.paid > 0) {
		throw new StockError(m.sale_edit_no_method());
	}

	// Each item must be one that can be sold here, and not one counted by number, lot or date.
	const ids = [...new Set(lines.map((l) => l.itemId))];
	const items = await tx
		.select({
			id: item.id,
			name: item.name,
			sellable: item.sellable,
			isActive: item.isActive,
			wholesale: item.wholesalePrice,
			cost: item.avgCost,
			stocked: item.stockTracked,
			needsMore: sql<boolean>`(${item.trackSerials} OR ${item.trackLots} OR ${item.trackExpiry})`
		})
		.from(item)
		.where(and(eq(item.orgId, orgId), inArray(item.id, ids), isNull(item.deletedAt)));
	const [org] = await tx
		.select({ minProfitPercent: organization.minProfitPercent })
		.from(organization)
		.where(eq(organization.id, orgId));
	const prices = await priceTable(orgId, ids, null, tx);
	const sees = actor.can('profit.view');
	for (const l of lines) {
		const it = items.find((i) => i.id === l.itemId);
		if (!it) throw new StockError(m.sales_err_item_not_here());
		if (!it.sellable || !it.isActive)
			throw new StockError(m.sales_err_not_for_sale({ name: it.name }));
		if (it.needsMore) throw new StockError(m.sale_edit_tracked({ item: it.name }));
		// A haggled price may not lose the shop money, or make less than it asks for. The
		// business's own wholesale price is no haggle.
		const wholesale = it.wholesale !== null && cents(l.unitPrice) === cents(Number(it.wholesale));
		if (wholesale) continue;
		const check = checkDiscount(
			l.unitPrice,
			prices.get(`${it.id}:${l.uomId}`) ?? null,
			it.stocked && Number(it.cost) > 0 ? Number(it.cost) : null,
			org.minProfitPercent
		);
		if (!check.ok) throw new StockError(discountRefusal(check, it.name, l.unitPrice, org, sees));
	}

	const why = input.reason.trim();
	const { returnId } = await removeSale(tx, actor, sale.id, `${m.sale_edit()}: ${why}`);

	const done = await checkout(tx, {
		orgId,
		userId,
		locationId: sale.fromLocationId,
		customerId: input.customerId,
		lines: lines.map((l) => ({ ...l, addMissing: actor.addMissing ?? false })),
		payments:
			!input.paidInFull && input.methodId && input.paid > 0
				? [{ methodId: input.methodId, amount: input.paid, reference: input.reference }]
				: [],
		payAllWith:
			input.paidInFull && input.methodId
				? { methodId: input.methodId, reference: input.reference }
				: null,
		note: input.note || null,
		today: input.date,
		allowOverLimit: actor.can('customers.credit'),
		allowDiscount: true,
		maxDiscountPercent: null,
		stockChecked: actor.can('stock.post'),
		salesPersonId: sale.salesPersonId,
		shares: found.shares.length
			? found.shares.map((s) => ({ salesPersonId: s.salesPersonId, share: Number(s.share) }))
			: null
	});

	// The bank screenshot filed with the old payment belongs to the corrected one if the same
	// money was paid by the same means.
	const [newPaymentId] = done.paymentIds.filter((id): id is number => id !== null);
	if (payment && newPaymentId) {
		await tx
			.update(transactionAttachment)
			.set({ transactionId: newPaymentId })
			.where(eq(transactionAttachment.transactionId, payment.id));
	}
	// It happened when it happened: the list and the Quick store sort by when it was recorded.
	await tx
		.update(stockDocument)
		.set({ createdAt: sale.createdAt })
		.where(eq(stockDocument.id, done.documentId));
	await tx
		.update(stockDocument)
		.set({
			note: `${REMOVED_NOTE}: ${m.sale_edit_replaced({ number: done.number, reason: why })}`.slice(
				0,
				255
			)
		})
		.where(eq(stockDocument.id, returnId));
	await actor.audit(tx, {
		table: 'stock_document',
		recordId: done.documentId,
		action: 'create',
		before: { editedFrom: sale.id, number: sale.number },
		after: { reason: why, total: done.total }
	});
	return { documentId: done.documentId, number: done.number, total: done.total };
}

/** Corrects a sale for the person making the request, in one transaction. */
export async function editSaleFor(event: RequestEvent, input: SaleEditInput, addMissing = false) {
	if (!mayEditSale(event.locals)) throw new StockError(m.sale_edit_cannot());
	const orgId = orgIdOf(event.locals);
	const actor: EditActor = {
		orgId,
		userId: event.locals.user!.id,
		can: (p) => hasPermission(event.locals, p),
		audit: (tx, entry) => recordAudit(tx, event, entry),
		addMissing
	};
	return db.transaction((tx) => editSale(tx, actor, input));
}

/**
 * Everything the correction dialog needs: the sale as it is, and the things to choose from. The
 * buying price goes only to whoever may see profit, as on the Quick store.
 */
export async function editDialogData(event: RequestEvent, saleId: number) {
	const orgId = orgIdOf(event.locals);
	const found = await saleForEdit(orgId, saleId);
	if (!found.ok) return { ok: false as const, error: found.blocked };
	const { sale, lines, payment } = found;
	await requireBranch(event.locals, sale.branchId);
	const sees = hasPermission(event.locals, 'profit.view');

	const catalogue = await sellingCatalogue(orgId, sale.fromLocationId!);
	const choices = catalogue.map((c) => ({
		value: c.id,
		name: c.name,
		image: c.image ?? undefined,
		description: c.sku,
		units: c.units.map((u) => ({ value: u.uomId, name: u.unit })),
		baseUomId: c.baseUomId
	}));
	// An item since taken off sale is still on this sale: keep it to be seen and kept.
	const lost = lines.filter((l) => !choices.some((c) => c.value === l.itemId));
	if (lost.length) {
		const symbols = await db
			.select({ id: uom.id, symbol: uom.symbol })
			.from(uom)
			.where(eq(uom.orgId, orgId));
		for (const l of lost) {
			choices.push({
				value: l.itemId,
				name: l.name,
				image: undefined,
				description: '',
				units: [{ value: l.uomId, name: symbols.find((s) => s.id === l.uomId)?.symbol ?? '' }],
				baseUomId: l.uomId
			});
		}
	}
	const ids = choices.map((c) => c.value);
	const [list, methods, customers, [org], costs] = await Promise.all([
		priceTable(orgId, ids, null),
		db
			.select({ value: paymentMethod.id, name: paymentMethod.name, status: paymentMethod.status })
			.from(paymentMethod)
			.where(and(eq(paymentMethod.orgId, orgId), isNull(paymentMethod.deletedAt)))
			.orderBy(asc(paymentMethod.id)),
		hasFeature(event.locals, 'customers')
			? db
					.select({
						value: customer.id,
						name: sql<string>`CONCAT(${customer.name}, IF(${customer.phone} IS NULL, '', CONCAT(' · ', ${customer.phone})))`,
						active: customer.isActive
					})
					.from(customer)
					.where(and(eq(customer.orgId, orgId), isNull(customer.deletedAt)))
					.orderBy(asc(customer.name))
			: Promise.resolve(null),
		db
			.select({ minProfitPercent: organization.minProfitPercent })
			.from(organization)
			.where(eq(organization.id, orgId)),
		sees && ids.length
			? db
					.select({ id: item.id, cost: item.avgCost, stocked: item.stockTracked })
					.from(item)
					.where(inArray(item.id, ids))
			: Promise.resolve([])
	]);
	return {
		ok: true as const,
		sale: {
			id: sale.id,
			number: sale.number,
			date: sale.docDate,
			customerId: sale.customerId,
			note: sale.note ?? '',
			lines: lines.map((l) => ({
				itemId: l.itemId,
				uomId: l.uomId,
				quantity: Number(l.quantity),
				unitPrice: Number(l.unitPrice ?? 0)
			})),
			methodId: payment?.paymentMethodId ?? null,
			paid: payment ? Number(payment.amount) : 0,
			paidInFull: !payment || Number(payment.amount) >= found.gross - 0.01,
			reference: payment?.reference ?? '',
			gross: found.gross
		},
		items: choices,
		methods: methods
			.filter((x) => x.status || x.value === payment?.paymentMethodId)
			.map(({ value, name }) => ({ value, name })),
		customers: customers
			? customers
					.filter((c) => c.active || c.value === sale.customerId)
					.map(({ value, name }) => ({ value, name }))
			: null,
		listPrices: Object.fromEntries(list),
		costs: Object.fromEntries(
			costs.filter((c) => c.stocked && Number(c.cost) > 0).map((c) => [c.id, Number(c.cost)])
		),
		minProfitPercent: org?.minProfitPercent ?? null
	};
}

/** The JSON endpoints' two halves, shared by the sales route and the Quick store's. */
export async function loadEditReply(event: RequestEvent) {
	if (!mayEditSale(event.locals))
		return json({ ok: false, error: m.sale_edit_cannot() }, { status: 403 });
	const saleId = Number(event.url.searchParams.get('saleId'));
	if (!Number.isInteger(saleId) || saleId <= 0) {
		return json({ ok: false, error: m.sale_edit_load_failed() }, { status: 400 });
	}
	return json(await editDialogData(event, saleId));
}

export async function saveEditReply(event: RequestEvent, addMissing = false) {
	if (!mayEditSale(event.locals))
		return json({ ok: false, error: m.sale_edit_cannot() }, { status: 403 });
	const parsed = saleEditSchema.safeParse(await event.request.json().catch(() => null));
	if (!parsed.success) {
		// The first thing wrong, in words a person can act on.
		const first = parsed.error.issues[0]?.path[0];
		const error =
			first === 'reason'
				? m.sale_edit_need_reason()
				: first === 'lines'
					? m.sale_edit_no_lines()
					: m.sale_edit_failed();
		return json({ ok: false, error }, { status: 400 });
	}
	try {
		const done = await editSaleFor(event, parsed.data, addMissing);
		await afterSale(orgIdOf(event.locals), done.documentId, { userId: event.locals.user!.id });
		return json({ ok: true, number: done.number, total: done.total });
	} catch (err) {
		if (err instanceof StockError || err instanceof WriteRefused) {
			return json({ ok: false, error: err.message }, { status: 400 });
		}
		throw err;
	}
}
