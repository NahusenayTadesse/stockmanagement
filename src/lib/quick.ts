/**
 * The Quick store's arithmetic, kept apart from the database and the browser so it can be tested:
 * what a sale of an item costs at the retail or the wholesale price, when wholesale is allowed,
 * and how many are left once the sales a phone has not yet sent are taken off what the server
 * last said.
 */
import { cents } from '$lib/money';

export type Tier = 'retail' | 'wholesale';

/** An item as the Quick store shows it. */
export type QuickItem = {
	id: number;
	name: string;
	nameAm: string | null;
	sku: string;
	unit: string;
	uomId: number;
	/** The list price, before tax. Null: not priced yet. */
	price: number | null;
	/** Null: not sold wholesale. */
	wholesale: number | null;
	/** The fewest units a wholesale sale may be. */
	wholesaleMin: number;
	/** Null for a service: nothing to run out of. */
	onHand: number | null;
	barcodes: string[];
	taxCode: 'standard' | 'zero' | 'exempt';
	totRate: number | null;
	/** What one cost the shop, from the stock it came in with. Null: not known yet. */
	cost: number | null;
	/** The item's photo, a stored file name. Null: none. */
	image: string | null;
};

export const sellsWholesale = (i: Pick<QuickItem, 'wholesale'>) =>
	i.wholesale !== null && i.wholesale > 0;

export type Quote =
	| { ok: true; unitPrice: number; net: number }
	| { ok: false; reason: 'empty' | 'no_price' | 'no_wholesale' | 'below_min' };

/** What `quantity` of an item costs at a tier (before tax); wholesale only from the item's minimum. */
export function quote(item: QuickItem, tier: Tier, quantity: number): Quote {
	if (!Number.isFinite(quantity) || quantity <= 0) return { ok: false, reason: 'empty' };
	if (tier === 'wholesale') {
		if (!sellsWholesale(item)) return { ok: false, reason: 'no_wholesale' };
		if (quantity < item.wholesaleMin) return { ok: false, reason: 'below_min' };
	}
	const unitPrice = tier === 'wholesale' ? (item.wholesale ?? 0) : (item.price ?? 0);
	if (unitPrice <= 0) return { ok: false, reason: 'no_price' };
	return { ok: true, unitPrice, net: cents(unitPrice * quantity) };
}

/** The tier a sale of this many most likely is: wholesale once the minimum is reached. */
export const suggestedTier = (item: QuickItem, quantity: number): Tier =>
	sellsWholesale(item) && quantity >= item.wholesaleMin ? 'wholesale' : 'retail';

/** How many are left: what the server said, less sales still waiting to be sent. */
export function leftOf(
	item: Pick<QuickItem, 'id' | 'onHand'>,
	waiting: { lines: { itemId: number; quantity: number }[] }[]
) {
	if (item.onHand === null) return null;
	const sold = waiting
		.flatMap((s) => s.lines)
		.filter((l) => l.itemId === item.id)
		.reduce((sum, l) => sum + l.quantity, 0);
	return Math.round((item.onHand - sold) * 10000) / 10000;
}

/** Items matching what was typed: part of the name, the code, or a scanned barcode. */
export function findItems(items: QuickItem[], text: string) {
	const q = text.trim().toLowerCase();
	if (!q) return items;
	return items.filter(
		(i) =>
			i.name.toLowerCase().includes(q) ||
			(i.nameAm ?? '').toLowerCase().includes(q) ||
			i.sku.toLowerCase().includes(q) ||
			i.barcodes.some((b) => b.toLowerCase() === q)
	);
}

/** The item a scanned or typed barcode names, if exactly one does. */
export const byBarcode = (items: QuickItem[], code: string) =>
	items.find((i) => i.barcodes.includes(code.trim())) ?? null;

/** What one sells for over what it cost: the profit on each, and as a share of the cost. */
export function margin(item: Pick<QuickItem, 'price' | 'cost'>) {
	if (item.price === null || item.cost === null || item.cost <= 0) return null;
	const each = cents(item.price - item.cost);
	return { each, percent: Math.round((each / item.cost) * 100) };
}

/**
 * What a sale still on the phone will make, before tax: what it sells for less what the items cost.
 * Null when an item has no buying price yet, since the sum would read as all profit.
 */
export function estimateProfit(
	lines: { itemId: number; quantity: number; unitPrice: number }[],
	items: Pick<QuickItem, 'id' | 'cost' | 'onHand'>[]
) {
	let total = 0;
	for (const l of lines) {
		const it = items.find((i) => i.id === l.itemId);
		// A service has no stock to cost: all of it is made.
		if (!it) return null;
		if (it.onHand !== null && (it.cost === null || it.cost <= 0)) return null;
		total += l.quantity * (l.unitPrice - (it.cost ?? 0));
	}
	return cents(total);
}

/**
 * The lowest a discounted sale may go: what one cost, plus the least profit the business asks of
 * a haggled sale (percent over the cost; none asked, the cost itself). Null when the cost is not
 * known, so there is nothing to keep it above.
 */
export function lowestPrice(cost: number | null, minProfitPercent: number | null) {
	if (cost === null || !(cost > 0)) return null;
	return cents(cost * (1 + Math.max(0, minProfitPercent ?? 0) / 100));
}

/**
 * Whether a price below the list price may stand. A price at or above the list price is never a
 * discount, so it is never refused here. `below_cost` is under what the goods cost; `thin` is
 * above it but under the profit the business asks for.
 */
export type DiscountCheck =
	{ ok: true } | { ok: false; reason: 'below_cost' | 'thin'; cost: number; lowest: number };

export function checkDiscount(
	unitPrice: number,
	listPrice: number | null,
	cost: number | null,
	minProfitPercent: number | null
): DiscountCheck {
	if (listPrice === null || cents(unitPrice) >= cents(listPrice)) return { ok: true };
	const lowest = lowestPrice(cost, minProfitPercent);
	if (lowest === null || cost === null) return { ok: true };
	if (cents(unitPrice) < cents(cost)) return { ok: false, reason: 'below_cost', cost, lowest };
	if (cents(unitPrice) < lowest) return { ok: false, reason: 'thin', cost, lowest };
	return { ok: true };
}
