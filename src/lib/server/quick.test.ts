import { beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { configureKit } from '@nahu/admin-kit/server/db';
import { inRollback, type TestTx } from '@nahu/admin-kit/server/testing/rollback';
import { db } from '$lib/server/db';
import {
	item,
	location,
	organization,
	paymentMethod,
	roles,
	stockBalance,
	stockDocument,
	stockDocumentLine,
	transactions,
	uom,
	user
} from '$lib/server/db/schema';
import { createOrganization } from '$lib/server/seedPermissions';
import { postDocument } from '$lib/server/stock/post';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { StockError } from '$lib/server/stock/errors';
import { manageIn, recentSales, sellQuick, type QuickActor } from './quick';
import { removeSale } from './saleRemoval';
import type { QuickSaleInput } from '$lib/schemas/quick';
import type { FeatureId } from '$lib/features';

beforeAll(() => configureKit({ db }));

const TODAY = new Date().toISOString().slice(0, 10);

/** A shop with 50 sacks of teff on the shelf: 100 each, 85 from 10 up. */
async function shop(
	tx: TestTx,
	{ can = ['all'], has = ['wholesale', 'barcodes'] as FeatureId[] } = {}
) {
	const { orgId, branchId } = await createOrganization(tx, { name: 'Quick test shop' });
	const [store] = await tx
		.select()
		.from(location)
		.where(and(eq(location.orgId, orgId), eq(location.kind, 'storage')));
	const units = await tx.select().from(uom).where(eq(uom.orgId, orgId));
	const pcs = units.find((u) => u.name === 'Piece')!.id;
	const [{ id: teff }] = await tx
		.insert(item)
		.values({
			orgId,
			sku: 'TEFF',
			name: 'Teff',
			baseUomId: pcs,
			salePrice: 100,
			wholesalePrice: 85,
			wholesaleMin: 10
		})
		.$returningId();
	const [grn] = await tx
		.insert(stockDocument)
		.values({
			orgId,
			type: 'adjustment',
			branchId,
			docDate: TODAY,
			fromLocationId: store.id,
			reason: 'opening'
		})
		.$returningId();
	await tx
		.insert(stockDocumentLine)
		.values({ orgId, documentId: grn.id, itemId: teff, uomId: pcs, quantity: 50, unitCost: 40 });
	await postDocument(tx, { orgId, documentId: grn.id, today: TODAY, approved: true });

	const [role] = await tx.select().from(roles).where(eq(roles.orgId, orgId)).limit(1);
	const userId = `quick-test-${Math.random().toString(36).slice(2)}`;
	await tx.insert(user).values({
		id: userId,
		name: 'Seller',
		email: `${userId}@example.com`,
		emailVerified: true,
		orgId,
		roleId: role.id
	});
	const actor: QuickActor = {
		orgId,
		userId,
		can: (p) => can.includes('all') || can.includes(p),
		has: (f) => has.includes(f),
		audit: async () => undefined
	};
	const sale = (over: Partial<QuickSaleInput> = {}): QuickSaleInput => ({
		requestKey: crypto.randomUUID(),
		locationId: store.id,
		lines: [{ itemId: teff, quantity: 3, unitPrice: 100, tier: 'retail' }],
		pay: 'cash',
		bank: null,
		soldAt: new Date().toISOString(),
		...over
	});
	return { orgId, store: store.id, teff, pcs, userId, actor, sale };
}

const onHand = async (tx: TestTx, itemId: number, locationId: number) => {
	const rows = await tx
		.select({ q: stockBalance.quantity })
		.from(stockBalance)
		.where(and(eq(stockBalance.itemId, itemId), eq(stockBalance.locationId, locationId)));
	return rows.reduce((s, r) => s + Number(r.q), 0);
};

async function refused(work: Promise<unknown>) {
	try {
		await work;
		return null;
	} catch (err) {
		if (err instanceof StockError || err instanceof WriteRefused) return err.message;
		throw err;
	}
}

describe('selling from the Quick store', () => {
	it('takes cash, takes the stock off, and files the money under cash', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			const done = await sellQuick(tx, s.actor, s.sale());
			const money = await tx.select().from(transactions).where(eq(transactions.orgId, s.orgId));
			const [method] = await tx
				.select()
				.from(paymentMethod)
				.where(eq(paymentMethod.id, money[0].paymentMethodId!));
			return { done, money, method, left: await onHand(tx, s.teff, s.store) };
		});
		expect(r.done.sale.total).toBe(300);
		expect(r.money).toHaveLength(1);
		expect(Number(r.money[0].amount)).toBe(300);
		expect(r.money[0].direction).toBe('in');
		expect(r.method.kind).toBe('cash');
		expect(r.left).toBe(47);
	});

	it('makes the bank a payment method once, and reuses the wallet the business already had', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			await sellQuick(tx, s.actor, s.sale({ pay: 'transfer', bank: 'cbe' }));
			await sellQuick(tx, s.actor, s.sale({ pay: 'transfer', bank: 'cbe' }));
			await sellQuick(tx, s.actor, s.sale({ pay: 'transfer', bank: 'telebirr' }));
			const noBank = await refused(
				sellQuick(tx, s.actor, s.sale({ pay: 'transfer', bank: 'nope' }))
			);
			const methods = await tx
				.select({ name: paymentMethod.name, kind: paymentMethod.kind })
				.from(paymentMethod)
				.where(eq(paymentMethod.orgId, s.orgId));
			const money = await tx.select().from(transactions).where(eq(transactions.orgId, s.orgId));
			return { methods, money, noBank };
		});
		expect(r.methods.filter((m) => m.name === 'Commercial Bank of Ethiopia (CBE)')).toEqual([
			{ name: 'Commercial Bank of Ethiopia (CBE)', kind: 'bank' }
		]);
		expect(r.methods.filter((m) => m.name === 'Telebirr')).toEqual([
			{ name: 'Telebirr', kind: 'mobile_money' }
		]);
		expect(r.money).toHaveLength(3);
		expect(r.noBank).not.toBeNull();
	});

	it('takes a transfer with no bank receipt, since it is optional', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			const bare = await sellQuick(tx, s.actor, s.sale({ pay: 'transfer', bank: 'cbe' }));
			return { bare };
		});
		expect(r.bare.sale.paymentIds).toHaveLength(1);
	});

	it('is made once however many times the phone sends it', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			const input = s.sale();
			const first = await sellQuick(tx, s.actor, input);
			const again = await sellQuick(tx, s.actor, input);
			return { first, again, left: await onHand(tx, s.teff, s.store) };
		});
		expect([r.first.replayed, r.again.replayed]).toEqual([false, true]);
		expect(r.again.sale.documentId).toBe(r.first.sale.documentId);
		expect(r.left).toBe(47);
	});

	it('sells wholesale only from the minimum, at the wholesale price, and only when the business has it', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx, { can: ['sales.record'] });
			const line = (quantity: number, unitPrice: number) => ({
				itemId: s.teff,
				quantity,
				unitPrice,
				tier: 'wholesale' as const
			});
			const few = await refused(sellQuick(tx, s.actor, s.sale({ lines: [line(9, 85)] })));
			const dear = await refused(sellQuick(tx, s.actor, s.sale({ lines: [line(10, 90)] })));
			const ok = await sellQuick(tx, s.actor, s.sale({ lines: [line(10, 85)] }));
			const off = await shop(tx, { has: [] });
			const without = await refused(
				sellQuick(
					tx,
					off.actor,
					off.sale({
						lines: [{ itemId: off.teff, quantity: 10, unitPrice: 85, tier: 'wholesale' }]
					})
				)
			);
			return { few, dear, ok, without, left: await onHand(tx, s.teff, s.store) };
		});
		expect(r.few).not.toBeNull();
		expect(r.dear).not.toBeNull();
		expect(r.without).not.toBeNull();
		expect(r.ok.sale.total).toBe(850);
		expect(r.left).toBe(40);
	});

	it('never refuses a sale already made for want of stock: what is missing is added, to be checked', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx, { can: ['sales.record'] });
			const done = await sellQuick(
				tx,
				s.actor,
				s.sale({ lines: [{ itemId: s.teff, quantity: 60, unitPrice: 100, tier: 'retail' }] })
			);
			return { done, left: await onHand(tx, s.teff, s.store) };
		});
		expect(r.done.sale.total).toBe(6000);
		expect(r.done.sale.addedStockId).not.toBeNull();
		expect(r.left).toBe(0);
	});
});

describe('a haggled price', () => {
	// The teff cost 40 and lists at 100.
	const at = (s: Awaited<ReturnType<typeof shop>>, unitPrice: number) =>
		s.sale({ lines: [{ itemId: s.teff, quantity: 2, unitPrice, tier: 'retail' }] });

	it('may go down to what it cost, and no lower: refused, saying why', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			const low = await refused(sellQuick(tx, s.actor, at(s, 39)));
			const same = await sellQuick(tx, s.actor, at(s, 40));
			const half = await sellQuick(tx, s.actor, at(s, 60));
			return { low, same, half, left: await onHand(tx, s.teff, s.store) };
		});
		expect(r.low).toMatch(/lowest you can sell it for is.*40/);
		expect(r.same.sale.total).toBe(80);
		expect(r.half.sale.total).toBe(120);
		// The refused sale took nothing off the shelf.
		expect(r.left).toBe(46);
	});

	it('must keep the least profit the business asks for', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			await tx
				.update(organization)
				.set({ minProfitPercent: 5 })
				.where(eq(organization.id, s.orgId));
			const thin = await refused(sellQuick(tx, s.actor, at(s, 41)));
			const below = await refused(sellQuick(tx, s.actor, at(s, 30)));
			const ok = await sellQuick(tx, s.actor, at(s, 42));
			// List price and above are no discount: never held to the minimum.
			const list = await sellQuick(tx, s.actor, at(s, 100));
			return { thin, below, ok, list };
		});
		expect(r.thin).toContain('5%');
		expect(r.below).toContain('cost');
		expect(r.ok.sale.total).toBe(84);
		expect(r.list.sale.total).toBe(200);
	});

	it('tells who may see profit the cost and the lowest price, and no one else', async () => {
		const r = await inRollback(async (tx) => {
			const owner = await shop(tx);
			await tx
				.update(organization)
				.set({ minProfitPercent: 10 })
				.where(eq(organization.id, owner.orgId));
			const seller = await shop(tx, { can: ['sales.record'] });
			await tx
				.update(organization)
				.set({ minProfitPercent: 10 })
				.where(eq(organization.id, seller.orgId));
			return {
				owner: await refused(sellQuick(tx, owner.actor, at(owner, 30))),
				seller: await refused(sellQuick(tx, seller.actor, at(seller, 30))),
				ownerThin: await refused(sellQuick(tx, owner.actor, at(owner, 43)))
			};
		});
		expect(r.owner).toContain('40');
		expect(r.owner).toContain('44');
		expect(r.ownerThin).toContain('44');
		expect(r.seller).not.toMatch(/40|44/);
	});
});

describe('keeping the stock and prices', () => {
	it('sets a count as an ordinary adjustment of the difference, and none when it already matches', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			await manageIn(tx, s.actor, {
				kind: 'count',
				locationId: s.store,
				itemId: s.teff,
				count: 20
			});
			const after = await onHand(tx, s.teff, s.store);
			const docs = await tx
				.select()
				.from(stockDocument)
				.where(and(eq(stockDocument.orgId, s.orgId), eq(stockDocument.reason, 'count')));
			await manageIn(tx, s.actor, {
				kind: 'count',
				locationId: s.store,
				itemId: s.teff,
				count: 20
			});
			const docsAgain = await tx
				.select()
				.from(stockDocument)
				.where(and(eq(stockDocument.orgId, s.orgId), eq(stockDocument.reason, 'count')));
			return { after, docs, docsAgain };
		});
		expect(r.after).toBe(20);
		expect(r.docs).toHaveLength(1);
		expect(r.docs[0].status).toBe('posted');
		expect(r.docsAgain).toHaveLength(1);
	});

	it('adds stock that came in', async () => {
		const left = await inRollback(async (tx) => {
			const s = await shop(tx);
			await manageIn(tx, s.actor, {
				kind: 'add',
				locationId: s.store,
				itemId: s.teff,
				quantity: 5,
				cost: 42
			});
			return onHand(tx, s.teff, s.store);
		});
		expect(left).toBe(55);
	});

	it('changes the price, and the wholesale price only where the business sells wholesale', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			await manageIn(tx, s.actor, {
				kind: 'price',
				itemId: s.teff,
				price: 120,
				wholesale: 100,
				wholesaleMin: 5,
				cost: null
			});
			const [on] = await tx.select().from(item).where(eq(item.id, s.teff));
			const plain = await shop(tx, { has: [] });
			await manageIn(tx, plain.actor, {
				kind: 'price',
				itemId: plain.teff,
				price: 130,
				wholesale: 1,
				wholesaleMin: 1,
				cost: null
			});
			const [off] = await tx.select().from(item).where(eq(item.id, plain.teff));
			return { on, off };
		});
		expect([r.on.salePrice, r.on.wholesalePrice, r.on.wholesaleMin]).toEqual([120, 100, 5]);
		expect([r.off.salePrice, r.off.wholesalePrice, r.off.wholesaleMin]).toEqual([130, 85, 10]);
	});

	it('adds an item with its first count, a code of its own, and the barcode once', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			const made = await manageIn(tx, s.actor, {
				kind: 'item',
				locationId: s.store,
				name: 'Sugar',
				uomId: null,
				price: 70,
				wholesale: 60,
				wholesaleMin: 20,
				cost: 50,
				count: 12,
				barcode: '6001',
				code: ''
			});
			const [row] = await tx.select().from(item).where(eq(item.id, made.id!));
			const dup = await refused(
				manageIn(tx, s.actor, {
					kind: 'item',
					locationId: s.store,
					name: 'Salt',
					uomId: null,
					price: 10,
					wholesale: null,
					wholesaleMin: null,
					cost: null,
					count: 0,
					barcode: '6001',
					code: ''
				})
			);
			return { row, dup, left: await onHand(tx, made.id!, s.store) };
		});
		expect(r.row.sku).toMatch(/^ITM-\d{4}$/);
		expect([r.row.salePrice, r.row.wholesalePrice, r.row.wholesaleMin]).toEqual([70, 60, 20]);
		expect(r.left).toBe(12);
		expect(r.dup).not.toBeNull();
	});

	it('refuses what the person may not do', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx, { can: ['sales.record'] });
			return {
				count: await refused(
					manageIn(tx, s.actor, { kind: 'count', locationId: s.store, itemId: s.teff, count: 1 })
				),
				price: await refused(
					manageIn(tx, s.actor, {
						kind: 'price',
						itemId: s.teff,
						price: 1,
						wholesale: null,
						wholesaleMin: null,
						cost: null
					})
				)
			};
		});
		expect(r.count).not.toBeNull();
		expect(r.price).not.toBeNull();
	});
});

describe('a new item with no unit named', () => {
	it('is counted in pieces, not whichever unit happens to come first', async () => {
		const symbol = await inRollback(async (tx) => {
			const s = await shop(tx);
			const made = await manageIn(tx, s.actor, {
				kind: 'item',
				locationId: s.store,
				name: 'Phone stand',
				uomId: null,
				price: 180,
				wholesale: null,
				wholesaleMin: null,
				cost: null,
				count: 0,
				barcode: '',
				code: ''
			});
			const [row] = await tx
				.select({ symbol: uom.symbol })
				.from(item)
				.innerJoin(uom, eq(uom.id, item.baseUomId))
				.where(eq(item.id, made.id!));
			return row.symbol;
		});
		expect(symbol).toBe('pcs');
	});
});

describe('what the sales made', () => {
	it('is what it sold for less what the goods cost, and nothing for a person who may not see profit', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			await sellQuick(tx, s.actor, s.sale());
			const seen = await recentSales(s.orgId, s.store, true, tx);
			const hidden = await recentSales(s.orgId, s.store, false, tx);
			return { seen, hidden };
		});
		// 3 sold at 100, the shelf cost 40 each: 300 - 120.
		expect(r.seen.map((x) => x.profit)).toEqual([180]);
		expect(r.hidden.map((x) => x.profit)).toEqual([null]);
	});

	it('says nothing for an item sold with no buying price, rather than counting it all as profit', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			const made = await manageIn(tx, s.actor, {
				kind: 'item',
				locationId: s.store,
				name: 'Mystery box',
				uomId: null,
				price: 100,
				wholesale: null,
				wholesaleMin: null,
				cost: null,
				count: 5,
				barcode: '',
				code: ''
			});
			await sellQuick(
				tx,
				s.actor,
				s.sale({ lines: [{ itemId: made.id!, quantity: 2, unitPrice: 100, tier: 'retail' }] })
			);
			await sellQuick(tx, s.actor, s.sale());
			return recentSales(s.orgId, s.store, true, tx);
		});
		// Newest first: the teff sale made 180; the mystery box has no cost, so no profit is claimed.
		expect(r.map((x) => x.profit)).toEqual([180, null]);
	});

	it('names how it was paid on each sale', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			await sellQuick(tx, s.actor, s.sale({ pay: 'transfer', bank: 'cbe' }));
			return recentSales(s.orgId, s.store, true, tx);
		});
		expect(r[0].method).toBe('Commercial Bank of Ethiopia (CBE)');
		expect(r[0].paid).toBe(300);
	});
});

describe('removing a sale', () => {
	it('puts the stock back, voids the money and takes the sale off the list, keeping it on record', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			const done = await sellQuick(tx, s.actor, s.sale());
			const afterSale = await onHand(tx, s.teff, s.store);
			const bare = await refused(removeSale(tx, s.actor, done.sale.documentId, ' '));
			await removeSale(tx, s.actor, done.sale.documentId, 'rang up twice');
			const twice = await refused(removeSale(tx, s.actor, done.sale.documentId, 'again'));
			const money = await tx.select().from(transactions).where(eq(transactions.orgId, s.orgId));
			const [sale] = await tx
				.select()
				.from(stockDocument)
				.where(eq(stockDocument.id, done.sale.documentId));
			return {
				afterSale,
				bare,
				twice,
				money,
				sale,
				left: await onHand(tx, s.teff, s.store),
				listed: await recentSales(s.orgId, s.store, false, tx)
			};
		});
		expect(r.afterSale).toBe(47);
		expect(r.bare).toBeTruthy();
		expect(r.twice).toBeTruthy();
		expect(r.left).toBe(50);
		expect(r.money.map((t) => t.status)).toEqual(['void']);
		expect(r.sale.status).toBe('posted');
		expect(r.listed).toEqual([]);
	});

	it('lets a seller undo only a sale of their own made today', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			const mine = await sellQuick(tx, s.actor, s.sale());
			const theirs = await sellQuick(tx, s.actor, s.sale());
			await tx
				.update(stockDocument)
				.set({ createdBy: null })
				.where(eq(stockDocument.id, theirs.sale.documentId));
			const seller = { ...s.actor, onlyOwnToday: true };
			return {
				other: await refused(removeSale(tx, seller, theirs.sale.documentId, 'not mine')),
				own: await refused(removeSale(tx, seller, mine.sale.documentId, 'rang up twice'))
			};
		});
		expect(r.other).toBeTruthy();
		expect(r.own).toBeFalsy();
	});

	it('refuses a payment someone already checked', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			const done = await sellQuick(tx, s.actor, s.sale());
			await tx
				.update(transactions)
				.set({ status: 'verified' })
				.where(eq(transactions.orgId, s.orgId));
			return {
				no: await refused(removeSale(tx, s.actor, done.sale.documentId, 'by mistake')),
				left: await onHand(tx, s.teff, s.store)
			};
		});
		expect(r.no).toBeTruthy();
		expect(r.left).toBe(47);
	});
});

describe('an item with a code of its own', () => {
	it('keeps the code, and refuses one already used', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			const input = {
				kind: 'item' as const,
				locationId: s.store,
				name: 'Charger T03',
				uomId: null,
				price: 300,
				wholesale: null,
				wholesaleMin: null,
				cost: 235,
				count: 6,
				barcode: '',
				code: 'T03'
			};
			const made = await manageIn(tx, s.actor, input);
			const dup = await refused(manageIn(tx, s.actor, { ...input, name: 'Another' }));
			const [row] = await tx.select().from(item).where(eq(item.id, made.id!));
			return { row, dup, left: await onHand(tx, made.id!, s.store) };
		});
		expect(r.row.sku).toBe('T03');
		expect(r.dup).toBeTruthy();
		expect(r.left).toBe(6);
	});
});

describe('changing the buying price with the selling price', () => {
	it('changes what the item costs, only when a new one is typed', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			const read = async () =>
				(
					await tx
						.select({ c: item.avgCost, p: item.salePrice })
						.from(item)
						.where(eq(item.id, s.teff))
				)[0];
			const was = await read();
			await manageIn(tx, s.actor, {
				kind: 'price',
				itemId: s.teff,
				price: 120,
				wholesale: 85,
				wholesaleMin: 10,
				cost: null
			});
			const priceOnly = await read();
			await manageIn(tx, s.actor, {
				kind: 'price',
				itemId: s.teff,
				price: 120,
				wholesale: 85,
				wholesaleMin: 10,
				cost: 55
			});
			return { was, priceOnly, after: await read() };
		});
		expect(r.was).toEqual({ c: 40, p: 100 });
		expect(r.priceOnly).toEqual({ c: 40, p: 120 });
		expect(r.after).toEqual({ c: 55, p: 120 });
	});
});
