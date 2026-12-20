import { beforeAll, describe, expect, it } from 'vitest';
import { and, eq } from 'drizzle-orm';
import { configureKit } from '@nahu/admin-kit/server/db';
import { inRollback, type TestTx } from '@nahu/admin-kit/server/testing/rollback';

import { db } from '$lib/server/db';
import {
	auditLog,
	commissionEntry,
	commissionRule,
	commissionTier,
	item,
	location,
	organization,
	paymentMethod,
	promoCode,
	roles,
	salesPerson,
	stockDocument,
	stockDocumentLine,
	supplier,
	transactions,
	uom,
	user
} from '$lib/server/db/schema';
import { createOrganization } from '$lib/server/seedPermissions';
import { postDocument } from '$lib/server/stock/post';
import { checkout } from './pos';
import { createReturn } from './returns';
import { profitReport } from './profit';
import { commissionStatement, payCommission, recreditSale, releaseCommission } from './commissions';
import { topSellers } from './commissions/report';

beforeAll(() => configureKit({ db, auditLog }));

const TODAY = '2026-12-20';

/** A phone shop selling phones (list 10,000, cost 8,000) with commission on, and two sellers. */
async function shop(tx: TestTx) {
	const { orgId, branchId } = await createOrganization(tx, { name: 'Commission test shop' });
	await tx
		.update(organization)
		.set({ features: { commissions: true }, maxDiscountPercent: 5 })
		.where(eq(organization.id, orgId));
	const [store] = await tx
		.select()
		.from(location)
		.where(and(eq(location.orgId, orgId), eq(location.kind, 'storage')));
	const [pcs] = await tx
		.select()
		.from(uom)
		.where(and(eq(uom.orgId, orgId), eq(uom.name, 'Piece')));
	const [{ id: phone }] = await tx
		.insert(item)
		.values({ orgId, sku: 'PH', name: 'Phone', baseUomId: pcs.id, salePrice: 10_000 })
		.$returningId();
	const [sup] = await tx
		.insert(supplier)
		.values({ orgId, name: 'S', phone: '0911' })
		.$returningId();
	const [grn] = await tx
		.insert(stockDocument)
		.values({
			orgId,
			type: 'receipt',
			branchId,
			docDate: TODAY,
			toLocationId: store.id,
			supplierId: sup.id
		})
		.$returningId();
	await tx.insert(stockDocumentLine).values({
		orgId,
		documentId: grn.id,
		itemId: phone,
		uomId: pcs.id,
		quantity: 10,
		unitCost: 8_000
	});
	await postDocument(tx, { orgId, documentId: grn.id, today: TODAY });

	const [role] = await tx.select().from(roles).where(eq(roles.orgId, orgId)).limit(1);
	const cashier = `com-test-${Math.random().toString(36).slice(2)}`;
	await tx.insert(user).values({
		id: cashier,
		name: 'Cashier',
		email: `${cashier}@example.com`,
		emailVerified: true,
		orgId,
		roleId: role.id
	});
	const [abel] = await tx
		.insert(salesPerson)
		.values({ orgId, name: 'Abel (broker)' })
		.$returningId();
	const [hana] = await tx
		.insert(salesPerson)
		.values({ orgId, name: 'Hana', userId: cashier })
		.$returningId();
	const [cash] = await tx
		.select()
		.from(paymentMethod)
		.where(and(eq(paymentMethod.orgId, orgId), eq(paymentMethod.kind, 'cash')));

	const sell = (over: Partial<Parameters<typeof checkout>[1]> = {}) =>
		checkout(tx, {
			orgId,
			userId: cashier,
			locationId: store.id,
			customerId: null,
			lines: [{ itemId: phone, uomId: pcs.id, quantity: 1, unitPrice: 10_000 }],
			payments: [{ methodId: cash.id, amount: 100_000 }],
			today: TODAY,
			allowOverLimit: false,
			allowDiscount: false,
			maxDiscountPercent: 5,
			...over
		});
	return { orgId, phone, pcs: pcs.id, cashier, abel: abel.id, hana: hana.id, cash: cash.id, sell };
}

const event = (userId: string) => ({
	locals: { user: { id: userId } },
	getClientAddress: () => ''
});

const earnedBy = async (tx: TestTx, orgId: number, personId: number) =>
	(
		await tx
			.select()
			.from(commissionEntry)
			.where(and(eq(commissionEntry.orgId, orgId), eq(commissionEntry.salesPersonId, personId)))
	).reduce((s, e) => s + e.amount, 0);

describe('commission on a sale', () => {
	it('picks the most specific rate, and a return takes back its share', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			await tx.insert(commissionRule).values([
				{ orgId: s.orgId, basis: 'sale', rate: 2 },
				{ orgId: s.orgId, itemId: s.phone, basis: 'fixed', rate: 300 },
				{ orgId: s.orgId, salesPersonId: s.abel, itemId: s.phone, basis: 'profit', rate: 10 }
			]);
			const toAbel = await s.sell({
				salesPersonId: s.abel,
				lines: [{ itemId: s.phone, uomId: s.pcs, quantity: 2, unitPrice: 10_000 }]
			});
			// Nobody picked: the cashier, who is a sales person, gets it.
			const own = await s.sell();
			const [ownDoc] = await tx
				.select()
				.from(stockDocument)
				.where(eq(stockDocument.id, own.documentId));
			const abelAfterSale = await earnedBy(tx, s.orgId, s.abel);

			const ret = await createReturn(tx, {
				orgId: s.orgId,
				documentId: toAbel.documentId,
				date: TODAY
			});
			await tx
				.update(stockDocumentLine)
				.set({ quantity: 1 })
				.where(eq(stockDocumentLine.documentId, ret));
			await postDocument(tx, { orgId: s.orgId, documentId: ret, today: TODAY });

			return {
				abelAfterSale,
				abelAfterReturn: await earnedBy(tx, s.orgId, s.abel),
				hana: await earnedBy(tx, s.orgId, s.hana),
				ownCredited: ownDoc.salesPersonId === s.hana
			};
		});
		// Abel: 10% of (20,000 − 16,000) = 400; returning one takes back 200.
		expect(r.abelAfterSale).toBe(400);
		expect(r.abelAfterReturn).toBe(200);
		// Hana, the cashier: the phone's own fixed 300 beats 2% of everything.
		expect(r.hana).toBe(300);
		expect(r.ownCredited).toBe(true);
	});

	it("takes a promo code's discount within the limit and credits its owner", async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			await tx.insert(commissionRule).values({ orgId: s.orgId, basis: 'sale', rate: 1 });
			await tx
				.insert(promoCode)
				.values({ orgId: s.orgId, code: 'ABEL10', salesPersonId: s.abel, discountPercent: 10 });
			// 10% off by the code is the business's own: beyond the seller's 5% limit, still allowed.
			const sale = await s.sell({
				promoCode: 'abel10',
				lines: [{ itemId: s.phone, uomId: s.pcs, quantity: 1, unitPrice: 9_000 }]
			});
			const [doc] = await tx
				.select()
				.from(stockDocument)
				.where(eq(stockDocument.id, sale.documentId));
			let refused = '';
			try {
				await s.sell({
					promoCode: 'NOPE',
					lines: [{ itemId: s.phone, uomId: s.pcs, quantity: 1, unitPrice: 10_000 }]
				});
			} catch (e) {
				refused = (e as Error).message;
			}
			const report = await topSellers(s.orgId, { from: TODAY, to: TODAY, branchIds: null }, tx);
			return {
				credited: doc.salesPersonId === s.abel,
				earned: await earnedBy(tx, s.orgId, s.abel),
				refused,
				top: report.people[0],
				code: report.codes[0]
			};
		});
		expect(r.credited).toBe(true);
		expect(r.earned).toBe(90);
		expect(r.refused).toContain('NOPE');
		expect(r.top.name).toBe('Abel (broker)');
		expect(r.top.discounts).toBe(1_000);
		expect(r.code.uses).toBe(1);
	});

	it('is paid once, owed again when the payment is voided, and moves with the sale', async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			await tx.insert(commissionRule).values({ orgId: s.orgId, basis: 'sale', rate: 5 });
			const sale = await s.sell({ salesPersonId: s.abel });
			const ev = event(s.cashier);
			const statement = () =>
				commissionStatement(s.orgId, { from: TODAY, to: TODAY, today: TODAY }, tx);

			const before = (await statement()).people.find((p) => p.id === s.abel)!.owed;
			const paid = await payCommission(tx, ev, s.orgId, {
				salesPersonId: s.abel,
				upTo: TODAY,
				methodId: s.cash,
				occurredOn: TODAY,
				reference: '',
				today: TODAY
			});
			const afterPay = (await statement()).people.find((p) => p.id === s.abel)!.owed;
			let moveRefused = '';
			try {
				await recreditSale(tx, ev, s.orgId, {
					saleId: sale.documentId,
					salesPersonId: s.hana,
					shares: []
				});
			} catch (e) {
				moveRefused = (e as Error).message;
			}

			await tx.update(transactions).set({ status: 'void' }).where(eq(transactions.id, paid.id));
			await releaseCommission(tx, ev, paid.id);
			const afterVoid = (await statement()).people.find((p) => p.id === s.abel)!.owed;

			await recreditSale(tx, ev, s.orgId, {
				saleId: sale.documentId,
				salesPersonId: null,
				shares: [
					{ salesPersonId: s.abel, share: 50 },
					{ salesPersonId: s.hana, share: 50 }
				]
			});
			return {
				before,
				paid: paid.amount,
				afterPay,
				moveRefused,
				afterVoid,
				abel: await earnedBy(tx, s.orgId, s.abel),
				hana: await earnedBy(tx, s.orgId, s.hana)
			};
		});
		expect(r.before).toBe(500);
		expect(r.paid).toBe(500);
		expect(r.afterPay).toBe(0);
		expect(r.moveRefused).not.toBe('');
		expect(r.afterVoid).toBe(500);
		expect(r.abel).toBe(250);
		expect(r.hana).toBe(250);
	});

	it("pays an ended month's bonus once, and counts commission in the profit", async () => {
		const r = await inRollback(async (tx) => {
			const s = await shop(tx);
			await tx.insert(commissionRule).values({ orgId: s.orgId, basis: 'sale', rate: 1 });
			await tx
				.insert(commissionTier)
				.values({ orgId: s.orgId, threshold: 10_000, bonusAmount: 1_000 });
			await s.sell({ salesPersonId: s.abel });
			// A month later: the month of the sale is over, its bonus can be paid.
			const later = '2027-01-25';
			const paid = await payCommission(tx, event(s.cashier), s.orgId, {
				salesPersonId: s.abel,
				upTo: later,
				methodId: s.cash,
				occurredOn: later,
				reference: '',
				today: later
			});
			const profit = await profitReport(s.orgId, { from: TODAY, to: TODAY, branchIds: null }, tx);
			return { paid: paid.amount, commission: profit.totals.commission };
		});
		expect(r.paid).toBe(1_100);
		expect(r.commission).toBe(100);
	});
});
