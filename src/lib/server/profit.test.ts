import { beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { configureKit } from '@nahu/admin-kit/server/db';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { inRollback, type TestTx } from '@nahu/admin-kit/server/testing/rollback';

import { db } from '$lib/server/db';
import {
	expenseCategory,
	item,
	supplier,
	location,
	organization,
	stockDocument,
	stockDocumentLine,
	transactions,
	uom
} from '$lib/server/db/schema';
import { createOrganization } from '$lib/server/seedPermissions';
import { postDocument } from '$lib/server/stock/post';
import { createReturn } from './returns';
import { expenseSummary, expenseValues } from './expenses';
import { previousPeriod, profitReport } from './profit';

beforeAll(() => configureKit({ db }));

const DAY = '2026-09-20';
const MONTH = { from: '2026-09-01', to: '2026-09-30' };

/** A VAT-registered shop with a cable (stocked) and a repair (a service). */
async function shop(tx: TestTx) {
	const { orgId, branchId } = await createOrganization(tx, { name: 'Profit test shop' });
	await tx.update(organization).set({ vatRegistered: true }).where(eq(organization.id, orgId));
	const [store] = await tx
		.select()
		.from(location)
		.where(and(eq(location.orgId, orgId), eq(location.kind, 'storage')));
	const [pcs] = await tx
		.select()
		.from(uom)
		.where(and(eq(uom.orgId, orgId), eq(uom.name, 'Piece')));
	const newItem = async (values: Partial<typeof item.$inferInsert>) =>
		(
			await tx
				.insert(item)
				.values({
					orgId,
					sku: `P-${Math.random()}`.slice(0, 12),
					name: 'x',
					baseUomId: pcs.id,
					...values
				})
				.$returningId()
		)[0].id;
	const [sup] = await tx
		.insert(supplier)
		.values({ orgId, name: 'S', phone: '0911000000' })
		.$returningId();
	const cable = await newItem({ name: 'Cable' });
	const repair = await newItem({ name: 'Repair', stockTracked: false });
	const categories = await tx
		.select({ id: expenseCategory.id, name: expenseCategory.name })
		.from(expenseCategory)
		.where(eq(expenseCategory.orgId, orgId));
	const category = (name: string) => categories.find((c) => c.name === name)!.id;

	const doc = async (
		values: Partial<typeof stockDocument.$inferInsert> & {
			type: 'receipt' | 'issue' | 'adjustment';
		},
		lines: Partial<typeof stockDocumentLine.$inferInsert>[]
	) => {
		const [d] = await tx
			.insert(stockDocument)
			.values({ orgId, branchId, docDate: DAY, ...values })
			.$returningId();
		for (const l of lines) {
			await tx
				.insert(stockDocumentLine)
				.values({ orgId, documentId: d.id, itemId: cable, uomId: pcs.id, quantity: 1, ...l });
		}
		await postDocument(tx, { orgId, documentId: d.id, today: DAY });
		return d.id;
	};

	const money = (values: Partial<typeof transactions.$inferInsert>) =>
		tx.insert(transactions).values({
			orgId,
			direction: 'out',
			amount: 0,
			occurredOn: DAY,
			purpose: 'expense',
			...values
		});

	return {
		orgId,
		branchId,
		store: store.id,
		supplierId: sup.id,
		cable,
		repair,
		category,
		doc,
		money
	};
}

describe('profit', () => {
	it('is sales less what the goods cost, the stock lost and the expenses, plus other income', async () => {
		await inRollback(async (tx) => {
			const s = await shop(tx);
			await s.doc({ type: 'receipt', toLocationId: s.store, supplierId: s.supplierId }, [
				{ quantity: 10, unitCost: 100 }
			]);
			// Four sold at 150, discounted from 160; one comes back.
			const sale = await s.doc({ type: 'issue', fromLocationId: s.store, party: 'Walk-in' }, [
				{ quantity: 4, unitPrice: 150, listPrice: 160 },
				{ itemId: s.repair, quantity: 1, unitPrice: 200 }
			]);
			const ret = await createReturn(tx, { orgId: s.orgId, documentId: sale, date: DAY });
			await tx
				.update(stockDocumentLine)
				.set({ quantity: 1 })
				.where(and(eq(stockDocumentLine.documentId, ret), eq(stockDocumentLine.itemId, s.cable)));
			await tx
				.delete(stockDocumentLine)
				.where(and(eq(stockDocumentLine.documentId, ret), eq(stockDocumentLine.itemId, s.repair)));
			await postDocument(tx, { orgId: s.orgId, documentId: ret, today: DAY });
			// Handed to the workshop, unpriced: not a sale.
			await s.doc({ type: 'issue', fromLocationId: s.store, party: 'Workshop' }, [{ quantity: 1 }]);
			// One damaged.
			await s.doc({ type: 'adjustment', fromLocationId: s.store, reason: 'damage' }, [
				{ quantity: -1 }
			]);

			// Rent for the whole business, part of a deposit back, transport with tax withheld,
			// a mistake voided, last month's tea, and a little other income.
			await s.money({ amount: 1000, expenseCategoryId: s.category('Rent') });
			await s.money({ direction: 'in', amount: 100, expenseCategoryId: s.category('Rent') });
			await s.money({
				amount: 300,
				withheld: 6,
				branchId: s.branchId,
				expenseCategoryId: s.category('Transport')
			});
			await s.money({ amount: 500, status: 'void', expenseCategoryId: s.category('Rent') });
			await s.money({
				amount: 70,
				occurredOn: '2026-08-20',
				expenseCategoryId: s.category('Tea & food')
			});
			await s.money({ direction: 'in', amount: 50, purpose: 'other_income' });

			const r = await profitReport(s.orgId, { ...MONTH, branchIds: null }, tx);
			expect(r.totals).toMatchObject({
				sales: 650, // 4 × 150 − 150 + 200, before VAT
				discounts: 30, // 4 × 10, less the 10 on the one returned
				cost: 300, // 3 cables at 100
				gross: 350,
				losses: 100,
				expenses: 1206, // 1000 − 100 + 300 + 6 withheld
				otherIncome: 50,
				net: -906
			});
			expect(r.previous.expenses).toBe(70);
			expect(r.expenses.map((e) => [e.category, e.amount])).toEqual([
				['Rent', 900],
				['Transport', 306]
			]);
			const cable = r.byItem.find((i) => i.itemId === s.cable)!;
			expect(cable).toMatchObject({ quantity: 3, sales: 450, cost: 300, profit: 150 });
			expect(r.byItem.find((i) => i.itemId === s.repair)).toMatchObject({
				profit: 200,
				margin: 100
			});
			expect(r.uncosted).toEqual([]);
			expect(r.belowCost).toBe(0);
			expect(r.chart.net.reduce((a, b) => a + b, 0)).toBeCloseTo(-906, 2);

			// One branch: the rent was the whole business's, so it is left out and said so.
			const branch = await profitReport(s.orgId, { ...MONTH, branchIds: [s.branchId] }, tx);
			expect(branch.totals.expenses).toBe(306);
			expect(branch.wholeBusinessExpenses).toBe(900);
		});
	});

	it('flags goods sold with no cost, and goods sold below cost', async () => {
		await inRollback(async (tx) => {
			const s = await shop(tx);
			await s.doc({ type: 'adjustment', fromLocationId: s.store, reason: 'opening' }, [
				{ quantity: 5, unitCost: 0 }
			]);
			await s.doc({ type: 'issue', fromLocationId: s.store, party: 'Walk-in' }, [
				{ quantity: 1, unitPrice: 80 }
			]);
			const r = await profitReport(s.orgId, { ...MONTH, branchIds: null }, tx);
			expect(r.uncosted.map((u) => u.itemId)).toEqual([s.cable]);
			// Opening stock is not a loss.
			expect(r.totals.losses).toBe(0);
		});
	});

	it('compares with the same number of days just before', () => {
		expect(previousPeriod('2026-09-01', '2026-09-30')).toEqual({
			from: '2026-08-02',
			to: '2026-08-31'
		});
	});
});

describe('expenses', () => {
	it('add up without the voided ones, biggest category first', () => {
		const s = expenseSummary(
			[
				{ total: 300, voided: false, category: 'Transport' },
				{ total: 1000, voided: false, category: 'Rent' },
				{ total: 999, voided: true, category: 'Rent' }
			],
			{ from: '2026-09-01', to: '2026-09-10' }
		);
		expect(s).toMatchObject({ total: 1300, count: 2, perDay: 130 });
		expect(s.categories[0]).toEqual({ category: 'Rent', amount: 1000, share: 76.9 });
	});

	it("refuse another business's category", async () => {
		await inRollback(async (tx) => {
			const a = await shop(tx);
			const b = await createOrganization(tx, { name: 'Another shop' });
			const [theirs] = await tx
				.select({ id: expenseCategory.id })
				.from(expenseCategory)
				.where(eq(expenseCategory.orgId, b.orgId))
				.limit(1);
			const values = {
				amount: 100,
				occurredOn: DAY,
				paymentMethodId: 0,
				party: '',
				description: '',
				reference: '',
				receiptNumber: '',
				branchId: 0
			};
			await expect(
				expenseValues(a.orgId, { ...values, expenseCategoryId: theirs.id }, undefined, tx)
			).rejects.toBeInstanceOf(WriteRefused);
			const ok = await expenseValues(
				a.orgId,
				{ ...values, expenseCategoryId: a.category('Rent') },
				undefined,
				tx
			);
			expect(ok).toMatchObject({ direction: 'out', purpose: 'expense', amount: 100 });
		});
	});
});
