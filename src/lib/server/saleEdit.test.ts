import { beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { configureKit } from '@nahu/admin-kit/server/db';
import { inRollback, type TestTx } from '@nahu/admin-kit/server/testing/rollback';
import { db } from '$lib/server/db';
import {
	item,
	location,
	organization,
	roles,
	stockBalance,
	stockDocument,
	stockDocumentLine,
	transactions,
	uom,
	user
} from '$lib/server/db/schema';
import { createOrganization } from '$lib/server/seedPermissions';
import { postDocument, StockError } from '$lib/server/stock/post';
import { sellQuick, type QuickActor } from './quick';
import { editSale, saleForEdit, type EditActor } from './saleEdit';
import type { SaleEditInput } from '$lib/schemas/saleEdit';

beforeAll(() => configureKit({ db }));

const TODAY = new Date().toISOString().slice(0, 10);

/** A shop with 50 teff on the shelf, bought at 40 and listed at 100. */
async function shop(tx: TestTx, can: string[] = ['all']) {
	const { orgId, branchId } = await createOrganization(tx, { name: 'Edit test shop' });
	const [store] = await tx
		.select()
		.from(location)
		.where(and(eq(location.orgId, orgId), eq(location.kind, 'storage')));
	const units = await tx.select().from(uom).where(eq(uom.orgId, orgId));
	const pcs = units.find((u) => u.name === 'Piece')!.id;
	const [{ id: teff }] = await tx
		.insert(item)
		.values({ orgId, sku: 'TEFF', name: 'Teff', baseUomId: pcs, salePrice: 100 })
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
	const userId = `edit-test-${Math.random().toString(36).slice(2)}`;
	await tx.insert(user).values({
		id: userId,
		name: 'Editor',
		email: `${userId}@example.com`,
		emailVerified: true,
		orgId,
		roleId: role.id
	});
	const has = (p: string) => can.includes('all') || can.includes(p);
	const quick: QuickActor = {
		orgId,
		userId,
		can: has,
		has: () => true,
		audit: async () => undefined
	};
	const editor: EditActor = { orgId, userId, can: has, audit: async () => undefined };
	const sold = await sellQuick(tx, quick, {
		requestKey: crypto.randomUUID(),
		locationId: store.id,
		lines: [{ itemId: teff, quantity: 3, unitPrice: 100, tier: 'retail' }],
		pay: 'cash',
		bank: null,
		soldAt: new Date().toISOString()
	});
	const edit = (over: Partial<SaleEditInput> = {}): SaleEditInput => ({
		saleId: sold.sale.documentId,
		reason: 'Haggled at the counter',
		date: TODAY,
		customerId: null,
		lines: [{ itemId: teff, uomId: pcs, quantity: 3, unitPrice: 100 }],
		methodId: null,
		paidInFull: true,
		paid: 0,
		reference: '',
		note: '',
		...over
	});
	return { orgId, store: store.id, teff, pcs, editor, sold, edit };
}

async function methodOf(tx: TestTx, saleId: number) {
	const [row] = await tx
		.select({ id: transactions.paymentMethodId })
		.from(transactions)
		.where(eq(transactions.documentId, saleId));
	return row.id!;
}

const onHand = async (tx: TestTx, itemId: number, locationId: number) =>
	(
		await tx
			.select({ q: stockBalance.quantity })
			.from(stockBalance)
			.where(and(eq(stockBalance.itemId, itemId), eq(stockBalance.locationId, locationId)))
	).reduce((s, r) => s + Number(r.q), 0);

async function refused(work: Promise<unknown>) {
	try {
		await work;
		return null;
	} catch (err) {
		if (err instanceof StockError) return err.message;
		throw err;
	}
}

describe('correcting a sale', () => {
	it('takes the old sale back and records the corrected one, with stock and money to match', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			const method = await methodOf(tx, s.sold.sale.documentId);
			// Haggled down to 80 each, and 4 taken instead of 3.
			const done = await editSale(
				tx,
				s.editor,
				s.edit({
					methodId: method,
					lines: [{ itemId: s.teff, uomId: s.pcs, quantity: 4, unitPrice: 80 }]
				})
			);
			const old = await saleForEdit(s.orgId, s.sold.sale.documentId, tx);
			const money = await tx.select().from(transactions).where(eq(transactions.orgId, s.orgId));
			const live = money.filter((t) => t.status !== 'void');
			return {
				done,
				gone: !old.ok,
				live,
				voided: money.length - live.length,
				left: await onHand(tx, s.teff, s.store)
			};
		});
		expect(r.done.total).toBe(320);
		expect(r.gone).toBe(true);
		expect(r.live).toHaveLength(1);
		expect(Number(r.live[0].amount)).toBe(320);
		expect(r.voided).toBe(1);
		expect(r.left).toBe(46);
	});

	it('keeps the day of the sale, and is refused for a day to come', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			const method = await methodOf(tx, s.sold.sale.documentId);
			const future = await refused(
				editSale(tx, s.editor, s.edit({ methodId: method, date: '2999-01-01' }))
			);
			const done = await editSale(tx, s.editor, s.edit({ methodId: method }));
			const [doc] = await tx
				.select()
				.from(stockDocument)
				.where(eq(stockDocument.id, done.documentId));
			return { future, day: doc.docDate };
		});
		expect(r.future).not.toBeNull();
		expect(r.day).toBe(TODAY);
	});

	it('holds a lowered price to the cost and the minimum profit, as a new sale is', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			const method = await methodOf(tx, s.sold.sale.documentId);
			const at = (unitPrice: number) =>
				s.edit({
					methodId: method,
					lines: [{ itemId: s.teff, uomId: s.pcs, quantity: 3, unitPrice }]
				});
			const low = await refused(editSale(tx, s.editor, at(30)));
			await tx
				.update(organization)
				.set({ minProfitPercent: 10 })
				.where(eq(organization.id, s.orgId));
			const thin = await refused(editSale(tx, s.editor, at(42)));
			const ok = await editSale(tx, s.editor, at(44));
			return { low, thin, ok };
		});
		expect(r.low).toMatch(/40/);
		expect(r.thin).toMatch(/10%/);
		expect(r.ok.total).toBe(132);
	});

	it('refuses to correct a sale twice, or one that was taken back', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			const method = await methodOf(tx, s.sold.sale.documentId);
			await editSale(tx, s.editor, s.edit({ methodId: method }));
			const found = await saleForEdit(s.orgId, s.sold.sale.documentId, tx);
			return {
				again: await refused(editSale(tx, s.editor, s.edit({ methodId: method }))),
				found
			};
		});
		expect(r.again).toBe(r.found.ok ? null : r.found.blocked);
		expect(r.found.ok).toBe(false);
		expect(r.again).toMatch(/taken back/);
	});

	it('needs a customer for any part left unpaid', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			const method = await methodOf(tx, s.sold.sale.documentId);
			const unpaid = await refused(
				editSale(tx, s.editor, s.edit({ methodId: method, paidInFull: false, paid: 100 }))
			);
			return { unpaid };
		});
		expect(r.unpaid).not.toBeNull();
	});
});
