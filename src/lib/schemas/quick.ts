/** The Quick store's forms. Client-safe: the phone checks a sale with the schema the server uses. */
import { z } from 'zod/v4';
import { BANKS } from '$lib/banks';

const BANK_CODES = BANKS.map((b) => b.value) as string[];

const quantity = z.number().positive().max(1_000_000);

/**
 * A sale as a phone sends it, possibly long after it was made. `requestKey` is made on the phone
 * when the sale is made, so one sent twice lands once. The price is the one the till charged:
 * the server checks it against the item's own (list, or wholesale from its minimum).
 */
export const quickSaleSchema = z
	.object({
		requestKey: z.uuid(),
		locationId: z.number().int().positive(),
		lines: z
			.array(
				z.object({
					itemId: z.number().int().positive(),
					quantity,
					unitPrice: z.number().min(0).max(100_000_000),
					tier: z.enum(['retail', 'wholesale'])
				})
			)
			.min(1)
			.max(100),
		pay: z.enum(['cash', 'transfer']),
		/** Which bank or wallet the transfer went into: a bank code, or `acct:<id>` of one of the business's accounts. */
		bank: z
			.string()
			.refine((b) => BANK_CODES.includes(b) || /^acct:\d+$/.test(b))
			.nullish(),
		/** When it was sold, by the phone's clock. */
		soldAt: z.iso.datetime()
	})
	.refine((d) => d.pay !== 'transfer' || d.bank, { path: ['bank'], message: 'Which bank' });
export type QuickSaleInput = z.infer<typeof quickSaleSchema>;

/** What is on the shelf, typed in as counted. */
export const quickCountSchema = z.object({
	kind: z.literal('count'),
	locationId: z.number().int().positive(),
	itemId: z.number().int().positive(),
	count: z.number().min(0).max(100_000_000)
});

/** Stock that came in: how many, and optionally what each cost. */
export const quickAddStockSchema = z.object({
	kind: z.literal('add'),
	locationId: z.number().int().positive(),
	itemId: z.number().int().positive(),
	quantity,
	cost: z.number().min(0).max(100_000_000).nullable().default(null)
});

/** An item's price, and its wholesale price and minimum when the business sells wholesale. */
export const quickPriceSchema = z.object({
	kind: z.literal('price'),
	itemId: z.number().int().positive(),
	price: z.number().min(0).max(100_000_000),
	wholesale: z.number().positive().max(100_000_000).nullable().default(null),
	wholesaleMin: z.number().int().min(1).max(1_000_000).nullable().default(null),
	/** What one costs to buy now, when it is being changed. Null: leave it as it is. */
	cost: z.number().min(0).max(100_000_000).nullable().default(null)
});

/** A new item: a name, a price and how many there are — the rest is optional. */
export const quickNewItemSchema = z.object({
	kind: z.literal('item'),
	locationId: z.number().int().positive(),
	name: z.string().trim().min(2).max(160),
	uomId: z.number().int().positive().nullable().default(null),
	price: z.number().min(0).max(100_000_000),
	wholesale: z.number().positive().max(100_000_000).nullable().default(null),
	wholesaleMin: z.number().int().min(1).max(1_000_000).nullable().default(null),
	cost: z.number().min(0).max(100_000_000).nullable().default(null),
	count: z.number().min(0).max(100_000_000).default(0),
	barcode: z.string().trim().max(64).default(''),
	/** The item's own code (its SKU). Empty: the next one in the shop's own series. */
	code: z.string().trim().max(40).default('')
});

export const quickManageSchema = z.discriminatedUnion('kind', [
	quickCountSchema,
	quickAddStockSchema,
	quickPriceSchema,
	quickNewItemSchema
]);
export type QuickManageInput = z.infer<typeof quickManageSchema>;
