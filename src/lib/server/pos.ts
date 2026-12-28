/**
 * The till. A POS sale is an ordinary sale — a posted issue with priced lines — made in one step:
 * the lines, the payments, the posting, all in one transaction. So everything that follows a sale
 * (credit, VAT/TOT, returns, the fiscal receipt, the e-invoice) follows a till sale too.
 *
 * Plain database code (the seed rings up its demo sales through here).
 */
import { and, desc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import {
	customer,
	item,
	location,
	paymentMethod,
	posCart,
	posCheckout,
	posShift,
	stockDocument,
	stockDocumentLine,
	transactions,
	user
} from '$lib/server/db/schema';
import { postDocument, StockError, type Tx } from '$lib/server/stock/post';
import { documentTotals } from '$lib/server/tax';
import { m } from '$lib/paraglide/messages.js';
import { discountPercent, priceListOf, priceTable } from '$lib/server/pricing';
import { cents } from '$lib/money';
import { factorIn, packsOf } from '$lib/server/units';
import { addMissingStock } from '$lib/server/addedAtSale';
import { nameOf, notifyHolders } from '$lib/server/notify';
import { orgHas } from '$lib/server/features';
import { settingsOf } from '$lib/server/commissions/earn';
import { saleCredit, saveShares } from '$lib/server/commissions/sale';
import { promoPrice, type Share } from '$lib/commissions';

type Reader = Pick<typeof db, 'select'>;

// ── Shifts ────────────────────────────────────────────────────────────────────────────────────

export async function currentShift(orgId: number, userId: string, reader: Reader = db) {
	const [row] = await reader
		.select({ shift: posShift, location: location.name, locationKind: location.kind })
		.from(posShift)
		.innerJoin(location, eq(location.id, posShift.locationId))
		.where(and(eq(posShift.orgId, orgId), eq(posShift.userId, userId), eq(posShift.status, 'open')))
		.orderBy(desc(posShift.id))
		.limit(1);
	return row ? { ...row.shift, location: row.location } : null;
}

export async function openShift(
	tx: Tx,
	input: { orgId: number; userId: string; locationId: number; openingFloat: number }
) {
	if (await currentShift(input.orgId, input.userId, tx)) {
		throw new StockError(m.sales_err_shift_already_open());
	}
	const [loc] = await tx
		.select({ id: location.id, branchId: location.branchId })
		.from(location)
		.where(
			and(
				eq(location.id, input.locationId),
				eq(location.orgId, input.orgId),
				isNull(location.deletedAt)
			)
		);
	if (!loc) throw new StockError(m.sales_err_choose_till_location());
	if (!(input.openingFloat >= 0)) throw new StockError(m.sales_err_float_negative());
	const [row] = await tx
		.insert(posShift)
		.values({
			orgId: input.orgId,
			branchId: loc.branchId,
			locationId: loc.id,
			userId: input.userId,
			openingFloat: cents(input.openingFloat)
		})
		.$returningId();
	return row.id;
}

/**
 * What a shift took, by payment method, and what the drawer should hold: the float, plus cash
 * taken, less cash paid out (refunds). Voided transactions left out.
 */
export async function shiftSummary(orgId: number, shiftId: number, reader: Reader = db) {
	const [shift] = await reader
		.select({ shift: posShift, cashier: user.name, location: location.name })
		.from(posShift)
		.innerJoin(user, eq(user.id, posShift.userId))
		.innerJoin(location, eq(location.id, posShift.locationId))
		.where(and(eq(posShift.id, shiftId), eq(posShift.orgId, orgId)));
	if (!shift) throw new StockError(m.sales_err_no_shift());

	const [byMethod, [sales]] = await Promise.all([
		reader
			.select({
				method: sql<string>`COALESCE(${paymentMethod.name}, ${m.sales_not_said()})`,
				kind: paymentMethod.kind,
				moneyIn: sql<number>`SUM(CASE WHEN ${transactions.direction} = 'in' THEN ${transactions.amount} ELSE 0 END)`,
				moneyOut: sql<number>`SUM(CASE WHEN ${transactions.direction} = 'out' THEN ${transactions.amount} ELSE 0 END)`,
				count: sql<number>`COUNT(*)`
			})
			.from(transactions)
			.leftJoin(paymentMethod, eq(paymentMethod.id, transactions.paymentMethodId))
			.where(
				and(
					eq(transactions.orgId, orgId),
					eq(transactions.shiftId, shiftId),
					ne(transactions.status, 'void'),
					isNull(transactions.deletedAt)
				)
			)
			.groupBy(paymentMethod.name, paymentMethod.kind),
		reader
			.select({ count: sql<number>`COUNT(*)` })
			.from(stockDocument)
			.where(
				and(
					eq(stockDocument.shiftId, shiftId),
					eq(stockDocument.type, 'issue'),
					eq(stockDocument.status, 'posted')
				)
			)
	]);

	const methods = byMethod.map((row) => ({
		method: row.method,
		kind: row.kind,
		moneyIn: cents(Number(row.moneyIn)),
		moneyOut: cents(Number(row.moneyOut)),
		count: Number(row.count)
	}));
	const cash = methods.filter((x) => x.kind === 'cash');
	const expectedCash = cents(
		shift.shift.openingFloat + cash.reduce((s, x) => s + x.moneyIn - x.moneyOut, 0)
	);
	return {
		shift: shift.shift,
		cashier: shift.cashier,
		location: shift.location,
		sales: Number(sales.count),
		taken: cents(methods.reduce((s, x) => s + x.moneyIn, 0)),
		methods,
		expectedCash
	};
}

export async function closeShift(
	tx: Tx,
	input: { orgId: number; shiftId: number; userId: string; countedCash: number; note?: string }
) {
	const summary = await shiftSummary(input.orgId, input.shiftId, tx);
	if (summary.shift.status !== 'open') throw new StockError(m.sales_err_shift_closed());
	if (!(input.countedCash >= 0)) throw new StockError(m.sales_err_counted_cash());
	await tx
		.update(posShift)
		.set({
			status: 'closed',
			closedAt: new Date(),
			closedBy: input.userId,
			expectedCash: summary.expectedCash,
			countedCash: cents(input.countedCash),
			note: input.note || null
		})
		.where(eq(posShift.id, input.shiftId));
	return { ...summary, countedCash: cents(input.countedCash) };
}

// ── Checkout ──────────────────────────────────────────────────────────────────────────────────

export type CartLine = {
	itemId: number;
	uomId: number;
	quantity: number;
	/** Before VAT, per unit above. */
	unitPrice: number;
	lotId?: number | null;
	serials?: string[];
	/** The seller has the goods though the system shows too few: add what is missing first. */
	addMissing?: boolean;
	/** With `addMissing`, on an item with expiry dates: the date on the goods found. */
	expiryDate?: string | null;
};
export type CartPayment = { methodId: number; amount: number; reference?: string };

/**
 * Rings up a sale — at the till, inside the seller's shift, or recorded without the till from a
 * location (`locationId`, no `shiftId`): checks the prices, records the payments, and posts it —
 * in the caller's transaction, so a refused sale leaves nothing behind.
 *
 * Paid more than the total? The change comes off the cash payment (only cash gives change).
 * Paid less? The rest goes on the customer's account (ዱቤ) — so a customer must be named, and
 * their credit limit applies.
 */
export async function checkout(
	tx: Tx,
	input: {
		orgId: number;
		userId: string;
		/** The till's shift the sale is rung up in. */
		shiftId?: number | null;
		/** Without the till: where the goods go out of. */
		locationId?: number | null;
		customerId: number | null;
		lines: CartLine[];
		payments: CartPayment[];
		/**
		 * Paid in full by one method, whatever the total comes to once tax is added (the Quick
		 * store, which does not work the total out): used instead of `payments`.
		 */
		payAllWith?: { methodId: number; reference?: string } | null;
		note?: string | null;
		today: string;
		/** The seller may take a customer over their credit limit. */
		allowOverLimit: boolean;
		/** The seller may discount beyond the business's limit, or sell below list price freely. */
		allowDiscount: boolean;
		/** The business's limit, in percent. Empty: none. */
		maxDiscountPercent: number | null;
		/**
		 * The seller may post adjustments: stock they add at this sale needs nobody else to check it.
		 */
		stockChecked?: boolean;
		/** Who gets the credit for the sale. Optional; a promo code can say instead. */
		salesPersonId?: number | null;
		/** The promo code typed. Optional: its discount applies, and its person is credited. */
		promoCode?: string | null;
		/** A sale shared by several people, when the business allows it. */
		shares?: Share[] | null;
	}
) {
	let shift: { id: number | null; branchId: number; locationId: number };
	if (input.shiftId) {
		const [open] = await tx
			.select()
			.from(posShift)
			.where(and(eq(posShift.id, input.shiftId), eq(posShift.orgId, input.orgId)));
		if (!open || open.status !== 'open') throw new StockError(m.sales_err_open_shift_first());
		if (open.userId !== input.userId) throw new StockError(m.sales_err_shift_not_yours());
		shift = open;
	} else {
		const [place] = input.locationId
			? await tx
					.select({ id: location.id, branchId: location.branchId })
					.from(location)
					.where(
						and(
							eq(location.id, input.locationId),
							eq(location.orgId, input.orgId),
							isNull(location.deletedAt)
						)
					)
			: [];
		if (!place) throw new StockError(m.sales_err_choose_till_location());
		shift = { id: null, branchId: place.branchId, locationId: place.id };
	}

	const lines = input.lines.filter((l) => l.quantity > 0);
	if (!lines.length) throw new StockError(m.sales_err_cart_empty());

	let buyerName: string | null = null;
	if (input.customerId) {
		const [c] = await tx
			.select({ name: customer.name })
			.from(customer)
			.where(
				and(
					eq(customer.id, input.customerId),
					eq(customer.orgId, input.orgId),
					eq(customer.isActive, true),
					isNull(customer.deletedAt)
				)
			);
		if (!c) throw new StockError(m.sales_err_choose_customer());
		buyerName = c.name;
	}

	// Who sold it, and the promo code used: only while the business uses sales people.
	const credit = (await orgHas(input.orgId, 'commissions', tx))
		? await saleCredit(tx, input.orgId, {
				salesPersonId: input.salesPersonId,
				promoCode: input.promoCode,
				shares: input.shares,
				today: input.today,
				settings: await settingsOf(input.orgId, tx)
			})
		: { salesPersonId: null, promoCodeId: null, discountPercent: null, shares: [] as Share[] };

	// Items, their units, and the prices they should sell at for this customer.
	const itemIds = [...new Set(lines.map((l) => l.itemId))];
	const [items, units] = await Promise.all([
		tx
			.select()
			.from(item)
			.where(and(eq(item.orgId, input.orgId), inArray(item.id, itemIds), isNull(item.deletedAt))),
		packsOf(tx, itemIds)
	]);
	const prices = await priceTable(
		input.orgId,
		itemIds,
		await priceListOf(input.orgId, input.customerId, tx),
		tx
	);

	for (const l of lines) {
		const it = items.find((i) => i.id === l.itemId);
		// Services and kits sell too: a service moves no stock, a kit takes its components.
		if (!it) throw new StockError(m.sales_err_item_not_here());
		if (!it.sellable || !it.isActive)
			throw new StockError(m.sales_err_not_for_sale({ name: it.name }));
		if (factorIn(units, it, l.uomId) === undefined) {
			throw new StockError(m.sales_err_not_in_unit({ name: it.name }));
		}
		if (!(l.unitPrice >= 0)) throw new StockError(m.sales_err_give_price({ name: it.name }));
		const list = prices.get(`${it.id}:${l.uomId}`) ?? null;
		// A promo code's discount is the business's own: only what goes beyond it is the seller's.
		const off = discountPercent(
			list === null ? null : promoPrice(list, credit.discountPercent),
			l.unitPrice
		);
		if (list === null && !input.allowDiscount && l.unitPrice === 0) {
			throw new StockError(m.sales_err_no_price_manager({ name: it.name }));
		}
		if (
			off > 0 &&
			!input.allowDiscount &&
			input.maxDiscountPercent !== null &&
			off > input.maxDiscountPercent + 0.001
		) {
			throw new StockError(
				m.sales_err_discount_limit({ off, name: it.name, limit: input.maxDiscountPercent })
			);
		}
	}

	const stocked = new Set(items.filter((i) => i.stockTracked).map((i) => i.id));
	const [doc] = await tx
		.insert(stockDocument)
		.values({
			orgId: input.orgId,
			type: 'issue',
			branchId: shift.branchId,
			docDate: input.today,
			fromLocationId: shift.locationId,
			customerId: input.customerId,
			shiftId: shift.id,
			note: input.note || null,
			salesPersonId: credit.salesPersonId,
			promoCodeId: credit.promoCodeId,
			createdBy: input.userId
		})
		.$returningId();
	await saveShares(tx, input.orgId, doc.id, credit.shares);

	for (const l of lines) {
		const list = prices.get(`${l.itemId}:${l.uomId}`) ?? null;
		await tx.insert(stockDocumentLine).values({
			orgId: input.orgId,
			documentId: doc.id,
			itemId: l.itemId,
			uomId: l.uomId,
			quantity: l.quantity,
			unitPrice: l.unitPrice,
			listPrice: list !== null && list !== l.unitPrice ? list : null,
			lotId: stocked.has(l.itemId) ? l.lotId || null : null,
			serials: stocked.has(l.itemId) && l.serials?.length ? l.serials.join('\n') : null
		});
	}

	// What it comes to, VAT and TOT included, as posting will fix them.
	const totals = (await documentTotals(input.orgId, doc.id, tx))!;
	const due = totals.gross;

	const methods = await tx
		.select()
		.from(paymentMethod)
		.where(and(eq(paymentMethod.orgId, input.orgId), isNull(paymentMethod.deletedAt)));
	const requested: CartPayment[] = input.payAllWith
		? [{ methodId: input.payAllWith.methodId, amount: due, reference: input.payAllWith.reference }]
		: input.payments;
	const payments = requested
		.map((p, index) => ({ ...p, index }))
		.filter((p) => p.amount > 0)
		.map((p) => {
			const method = methods.find((x) => x.id === p.methodId);
			if (!method) throw new StockError(m.sales_err_choose_method());
			return { ...p, amount: cents(p.amount), method };
		});

	let paid = cents(payments.reduce((s, p) => s + p.amount, 0));
	let change = 0;
	if (paid > due + 0.004) {
		// Only cash gives change: take it off the cash tendered.
		change = cents(paid - due);
		const cash = payments.find((p) => p.method.kind === 'cash' && p.amount >= change);
		if (!cash) {
			throw new StockError(m.sales_err_only_cash_change());
		}
		cash.amount = cents(cash.amount - change);
		paid = due;
	}
	if (paid < due - 0.004 && !input.customerId) {
		throw new StockError(m.sales_err_collect_more({ amount: (due - paid).toFixed(2) }));
	}

	const ids: number[] = [];
	/** By payment line as it was posted: the transaction it became (a receipt is filed under it). */
	const paymentIds: (number | null)[] = requested.map(() => null);
	for (const p of payments.filter((x) => x.amount > 0)) {
		const reference = p.reference?.trim() || null;
		if (reference) {
			const [dup] = await tx
				.select({ id: transactions.id })
				.from(transactions)
				.where(
					and(
						eq(transactions.orgId, input.orgId),
						sql`LOWER(${transactions.reference}) = LOWER(${reference})`,
						ne(transactions.status, 'void'),
						isNull(transactions.deletedAt)
					)
				);
			if (dup) {
				throw new StockError(m.sales_err_reference_used({ reference, id: dup.id }));
			}
		}
		const [row] = await tx
			.insert(transactions)
			.values({
				orgId: input.orgId,
				branchId: shift.branchId,
				direction: 'in',
				amount: p.amount,
				occurredOn: input.today,
				paymentMethodId: p.method.id,
				purpose: 'sale',
				reference,
				party: buyerName ?? 'Walk-in',
				customerId: input.customerId,
				documentId: doc.id,
				shiftId: shift.id,
				createdBy: input.userId
			})
			.$returningId();
		ids.push(row.id);
		paymentIds[p.index] = row.id;
	}
	if (ids.length) {
		await tx
			.update(stockDocument)
			.set({ transactionId: ids[0] })
			.where(eq(stockDocument.id, doc.id));
	}

	// Goods the seller has though the system shows too few: brought in first, so the sale can take them.
	const addedId = await addMissingStock(tx, {
		orgId: input.orgId,
		userId: input.userId,
		saleId: doc.id,
		branchId: shift.branchId,
		locationId: shift.locationId,
		today: input.today,
		lines,
		checked: input.stockChecked ?? false
	});

	const { number } = await postDocument(tx, {
		orgId: input.orgId,
		documentId: doc.id,
		userId: input.userId,
		today: input.today,
		allowOverLimit: input.allowOverLimit
	});
	if (addedId) {
		await tx.update(stockDocument).set({ reference: number }).where(eq(stockDocument.id, addedId));
		// Not the seller's to check: whoever posts stock at this branch is asked to look it over.
		if (!input.stockChecked) {
			await notifyHolders(
				tx,
				input.orgId,
				'stock.post',
				{
					kind: 'stock.added_at_sale',
					params: {
						sale: number,
						lines: lines.filter((l) => l.addMissing).length,
						by: await nameOf(tx, input.userId)
					},
					href: '/dashboard/stock/added-at-sale'
				},
				{ except: input.userId, branchId: shift.branchId }
			);
		}
	}

	return {
		documentId: doc.id,
		number,
		total: due,
		paid,
		change,
		onCredit: cents(due - paid),
		paymentIds,
		/** The adjustment that brought in what the system was missing, if any. */
		addedStockId: addedId
	};
}

// ── Held carts ────────────────────────────────────────────────────────────────────────────────

export async function holdCart(
	tx: Pick<typeof db, 'insert'>,
	input: {
		orgId: number;
		userId: string;
		shiftId: number | null;
		label: string | null;
		customerId: number | null;
		cart: unknown;
	}
) {
	const [row] = await tx
		.insert(posCart)
		.values({
			orgId: input.orgId,
			userId: input.userId,
			shiftId: input.shiftId,
			label: input.label,
			customerId: input.customerId,
			cart: JSON.stringify(input.cart)
		})
		.$returningId();
	return row.id;
}

export async function heldCarts(orgId: number, reader: Reader = db) {
	const rows = await reader
		.select({
			id: posCart.id,
			label: posCart.label,
			cart: posCart.cart,
			customerId: posCart.customerId,
			createdAt: posCart.createdAt,
			by: user.name
		})
		.from(posCart)
		.leftJoin(user, eq(user.id, posCart.userId))
		.where(eq(posCart.orgId, orgId))
		.orderBy(desc(posCart.id))
		.limit(50);
	return rows.map((r) => ({ ...r, cart: JSON.parse(r.cart) as unknown }));
}

/** Takes a held cart back: it leaves the list. */
export async function takeCart(tx: Tx, orgId: number, id: number) {
	const [row] = await tx
		.select()
		.from(posCart)
		.where(and(eq(posCart.id, id), eq(posCart.orgId, orgId)));
	if (!row) return null;
	await tx.delete(posCart).where(eq(posCart.id, row.id));
	return { ...row, cart: JSON.parse(row.cart) as unknown };
}

export type CheckoutResult = Awaited<ReturnType<typeof checkout>>;

/** An upsert serializes concurrent requests with the same unique key until their sale commits. */
export async function checkoutOnce(
	tx: Tx,
	input: Parameters<typeof checkout>[1],
	requestKey: string,
	payloadHash: string
): Promise<{ sale: CheckoutResult; replayed: boolean }> {
	await tx
		.insert(posCheckout)
		.values({ orgId: input.orgId, requestKey, userId: input.userId, payloadHash })
		.onDuplicateKeyUpdate({ set: { requestKey: sql`${posCheckout.requestKey}` } });
	const [request] = await tx
		.select()
		.from(posCheckout)
		.where(and(eq(posCheckout.orgId, input.orgId), eq(posCheckout.requestKey, requestKey)))
		.for('update');
	if (request.userId !== input.userId || request.payloadHash !== payloadHash) {
		throw new StockError(m.sales_checkout_changed());
	}
	if (request.result) return { sale: JSON.parse(request.result) as CheckoutResult, replayed: true };
	const sale = await checkout(tx, input);
	await tx
		.update(posCheckout)
		.set({ result: JSON.stringify(sale) })
		.where(eq(posCheckout.id, request.id));
	return { sale, replayed: false };
}

export async function checkoutResult(
	orgId: number,
	userId: string,
	requestKey: string,
	reader: Reader = db
) {
	const [request] = await reader
		.select({ result: posCheckout.result })
		.from(posCheckout)
		.where(
			and(
				eq(posCheckout.orgId, orgId),
				eq(posCheckout.userId, userId),
				eq(posCheckout.requestKey, requestKey)
			)
		);
	return request?.result ? (JSON.parse(request.result) as CheckoutResult) : null;
}
