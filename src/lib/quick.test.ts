import { describe, expect, it } from 'vitest';
import {
	byBarcode,
	checkDiscount,
	estimateProfit,
	findItems,
	leftOf,
	lowestPrice,
	margin,
	quote,
	suggestedTier,
	type QuickItem
} from './quick';
import { BANKS, bankOf } from './banks';

const rice: QuickItem = {
	id: 1,
	name: 'Rice',
	nameAm: 'ሩዝ',
	sku: 'ITM-0001',
	unit: 'kg',
	uomId: 1,
	price: 100,
	wholesale: 85,
	wholesaleMin: 10,
	onHand: 50,
	barcodes: ['6001'],
	taxCode: 'standard',
	totRate: null,
	cost: 60,
	image: null
};
const oil = {
	...rice,
	id: 2,
	name: 'Oil',
	nameAm: null,
	sku: 'ITM-0002',
	wholesale: null,
	barcodes: []
};

describe('quote', () => {
	it('prices retail at the list price', () => {
		expect(quote(rice, 'retail', 3)).toEqual({ ok: true, unitPrice: 100, net: 300 });
	});
	it('allows wholesale only from the minimum', () => {
		expect(quote(rice, 'wholesale', 9)).toEqual({ ok: false, reason: 'below_min' });
		expect(quote(rice, 'wholesale', 10)).toEqual({ ok: true, unitPrice: 85, net: 850 });
	});
	it('refuses wholesale where there is no wholesale price', () => {
		expect(quote(oil, 'wholesale', 100)).toEqual({ ok: false, reason: 'no_wholesale' });
	});
	it('refuses an empty quantity and an unpriced item', () => {
		expect(quote(rice, 'retail', 0)).toEqual({ ok: false, reason: 'empty' });
		expect(quote({ ...rice, price: null }, 'retail', 1)).toEqual({ ok: false, reason: 'no_price' });
	});
	it('works in cents for fractions', () => {
		expect(quote({ ...rice, price: 33.33 }, 'retail', 3)).toEqual({
			ok: true,
			unitPrice: 33.33,
			net: 99.99
		});
	});
});

describe('suggestedTier', () => {
	it('is wholesale at the minimum, only when the item has a wholesale price', () => {
		expect(suggestedTier(rice, 9)).toBe('retail');
		expect(suggestedTier(rice, 10)).toBe('wholesale');
		expect(suggestedTier(oil, 1000)).toBe('retail');
	});
});

describe('leftOf', () => {
	it('takes unsent sales off the count', () => {
		const waiting = [
			{
				lines: [
					{ itemId: 1, quantity: 2 },
					{ itemId: 2, quantity: 5 }
				]
			},
			{ lines: [{ itemId: 1, quantity: 1.5 }] }
		];
		expect(leftOf(rice, waiting)).toBe(46.5);
	});
	it('can go below nothing: a sale already made is never refused', () => {
		expect(leftOf({ id: 1, onHand: 1 }, [{ lines: [{ itemId: 1, quantity: 3 }] }])).toBe(-2);
	});
	it('has no count for a service', () => {
		expect(leftOf({ id: 1, onHand: null }, [])).toBeNull();
	});
});

describe('finding items', () => {
	it('matches name, Amharic name, code and barcode', () => {
		const all = [rice, oil];
		expect(findItems(all, 'ric')).toEqual([rice]);
		expect(findItems(all, 'ሩዝ')).toEqual([rice]);
		expect(findItems(all, 'itm-0002')).toEqual([oil]);
		expect(findItems(all, '6001')).toEqual([rice]);
		expect(findItems(all, '')).toEqual(all);
	});
	it('finds one item by barcode', () => {
		expect(byBarcode([rice, oil], ' 6001 ')).toEqual(rice);
		expect(byBarcode([rice, oil], '999')).toBeNull();
	});
});

describe('banks', () => {
	it('has unique codes and names, and always offers another bank', () => {
		expect(new Set(BANKS.map((b) => b.value)).size).toBe(BANKS.length);
		expect(new Set(BANKS.map((b) => b.name)).size).toBe(BANKS.length);
		expect(bankOf('other')).not.toBeNull();
	});
	it('puts wallets under mobile money', () => {
		expect(bankOf('telebirr')?.kind).toBe('mobile_money');
		expect(bankOf('cbe')?.kind).toBe('bank');
		expect(bankOf('nope')).toBeNull();
	});
});

describe('profit', () => {
	it('works out what each one makes over what it cost', () => {
		expect(margin(rice)).toEqual({ each: 40, percent: 67 });
		expect(margin({ price: 100, cost: null })).toBeNull();
		expect(margin({ price: null, cost: 60 })).toBeNull();
		expect(margin({ price: 100, cost: 0 })).toBeNull();
	});
	it('estimates a sale still waiting, and says nothing when a cost is missing', () => {
		const lines = [{ itemId: 1, quantity: 3, unitPrice: 100 }];
		expect(estimateProfit(lines, [rice])).toBe(120);
		expect(estimateProfit(lines, [{ ...rice, cost: null }])).toBeNull();
		expect(estimateProfit(lines, [])).toBeNull();
		// A service costs nothing in stock, so all of it is made.
		expect(estimateProfit(lines, [{ ...rice, cost: null, onHand: null }])).toBe(300);
	});
});

describe('the lowest a haggled price may go', () => {
	it('is the cost plus the profit asked, or the cost alone, or unknown', () => {
		expect(lowestPrice(40, null)).toBe(40);
		expect(lowestPrice(40, 5)).toBe(42);
		expect(lowestPrice(null, 5)).toBeNull();
		expect(lowestPrice(0, 5)).toBeNull();
	});

	it('holds only a price under the list price, and only when the cost is known', () => {
		expect(checkDiscount(39, 100, 40, null)).toMatchObject({ ok: false, reason: 'below_cost' });
		expect(checkDiscount(41, 100, 40, 5)).toMatchObject({ ok: false, reason: 'thin', lowest: 42 });
		expect(checkDiscount(42, 100, 40, 5)).toEqual({ ok: true });
		expect(checkDiscount(100, 100, 40, 5)).toEqual({ ok: true });
		// A list price set under the cost is not made worse by this.
		expect(checkDiscount(30, 30, 40, 5)).toEqual({ ok: true });
		expect(checkDiscount(10, 100, null, 5)).toEqual({ ok: true });
	});
});
