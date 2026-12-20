import { describe, expect, it } from 'vitest';
import {
	bonusFor,
	checkShares,
	commissionOf,
	commissionSettings,
	equalShares,
	nextTier,
	normalCode,
	promoPrice,
	promoProblem,
	ruleFor,
	suggestCode,
	takenBack,
	tiersFor,
	type RuleRow
} from './commissions';

const rule = (r: Partial<RuleRow> & { id: number }): RuleRow => ({
	salesPersonId: null,
	itemId: null,
	categoryId: null,
	basis: 'sale',
	rate: 1,
	validFrom: null,
	validTo: null,
	...r
});

describe('which rate a sale line earns by', () => {
	const rules = [
		rule({ id: 1, rate: 2 }),
		rule({ id: 2, categoryId: 7, rate: 3 }),
		rule({ id: 3, itemId: 50, basis: 'fixed', rate: 300 }),
		rule({ id: 4, salesPersonId: 9, rate: 5 }),
		rule({ id: 5, salesPersonId: 9, itemId: 50, basis: 'none' })
	];
	const line = { salesPersonId: 1, itemId: 10, categoryId: null, day: '2026-12-20' };

	it('falls back to the rate for everything', () => {
		expect(ruleFor(rules, line)?.id).toBe(1);
	});
	it('prefers the category, then the item', () => {
		expect(ruleFor(rules, { ...line, categoryId: 7 })?.id).toBe(2);
		expect(ruleFor(rules, { ...line, itemId: 50, categoryId: 7 })?.id).toBe(3);
	});
	it("prefers a person's own rate, and a product beats a person's general deal", () => {
		expect(ruleFor(rules, { ...line, salesPersonId: 9 })?.id).toBe(4);
		expect(ruleFor(rules, { ...line, salesPersonId: 9, categoryId: 7 })?.id).toBe(2);
		expect(ruleFor(rules, { ...line, salesPersonId: 9, itemId: 50 })?.id).toBe(5);
	});
	it('keeps to the dates, and the later start wins a tie', () => {
		const dated = [
			rule({ id: 1, rate: 2 }),
			rule({ id: 2, rate: 4, validFrom: '2026-12-01' }),
			rule({ id: 3, rate: 9, validTo: '2026-11-30' })
		];
		expect(ruleFor(dated, { ...line, day: '2026-11-15' })?.id).toBe(3);
		expect(ruleFor(dated, { ...line, day: '2026-12-15' })?.id).toBe(2);
	});
	it('ignores switched-off rules, and has nothing when none match', () => {
		expect(ruleFor([rule({ id: 1, isActive: false })], line)).toBeNull();
		expect(ruleFor([rule({ id: 1, itemId: 99 })], line)).toBeNull();
	});
});

describe('what a line earns', () => {
	const line = { sales: 10_000, cost: 8_000, quantity: 2 };
	it('as a percent of the sale or the profit, a fixed amount, or nothing', () => {
		expect(commissionOf({ basis: 'sale', rate: 2 }, line)).toBe(200);
		expect(commissionOf({ basis: 'profit', rate: 10 }, line)).toBe(200);
		expect(commissionOf({ basis: 'fixed', rate: 300 }, line)).toBe(600);
		expect(commissionOf({ basis: 'none', rate: 5 }, line)).toBe(0);
		expect(commissionOf(null, line)).toBe(0);
	});
	it('never below nothing on a loss, and a share takes its part', () => {
		expect(commissionOf({ basis: 'profit', rate: 10 }, { ...line, cost: 12_000 })).toBe(0);
		expect(commissionOf({ basis: 'sale', rate: 2 }, line, 50)).toBe(100);
	});
	it('a return takes back its share, whatever the rate is now', () => {
		expect(takenBack(600, 2, 1)).toBe(-300);
		expect(takenBack(600, 2, 5)).toBe(-600);
		expect(takenBack(600, 0, 1)).toBe(0);
	});
});

describe('monthly bonus', () => {
	const tiers = [
		{ id: 1, salesPersonId: null, threshold: 50_000, bonusPercent: null, bonusAmount: 1_000 },
		{ id: 2, salesPersonId: null, threshold: 100_000, bonusPercent: 2, bonusAmount: null },
		{ id: 3, salesPersonId: 9, threshold: 10_000, bonusPercent: null, bonusAmount: 500 }
	];
	it("uses a person's own levels, else the business's", () => {
		expect(tiersFor(tiers, 9).map((t) => t.id)).toEqual([3]);
		expect(tiersFor(tiers, 1).map((t) => t.id)).toEqual([1, 2]);
	});
	it('pays the highest level reached', () => {
		const mine = tiersFor(tiers, 1);
		expect(bonusFor(mine, 40_000).amount).toBe(0);
		expect(bonusFor(mine, 60_000).amount).toBe(1_000);
		expect(bonusFor(mine, 150_000).amount).toBe(3_000);
		expect(nextTier(mine, 60_000)?.toGo).toBe(40_000);
	});
});

describe('promo codes and shares', () => {
	it('reads codes the same however they are typed', () => {
		expect(normalCode(' abel 10 ')).toBe('ABEL10');
		expect(suggestCode('Abel Kebede', ['ABEL10'])).toBe('ABEL11');
	});
	it('says why a code cannot be used today', () => {
		const code = {
			isActive: true,
			validFrom: '2026-12-01',
			validTo: '2026-12-31',
			maxUses: 3,
			uses: 0
		};
		expect(promoProblem(code, '2026-12-20')).toBeNull();
		expect(promoProblem(code, '2026-11-20')).toBe('early');
		expect(promoProblem(code, '2027-01-02')).toBe('expired');
		expect(promoProblem({ ...code, uses: 3 }, '2026-12-20')).toBe('used_up');
		expect(promoProblem({ ...code, isActive: false }, '2026-12-20')).toBe('off');
		expect(promoProblem(null, '2026-12-20')).toBe('unknown');
		expect(promoPrice(1000, 10)).toBe(900);
		expect(promoPrice(1000, null)).toBe(1000);
	});
	it('shares add up to 100, each person once', () => {
		expect(
			checkShares([
				{ salesPersonId: 1, share: 60 },
				{ salesPersonId: 2, share: 40 }
			])
		).not.toBeNull();
		expect(
			checkShares([
				{ salesPersonId: 1, share: 60 },
				{ salesPersonId: 2, share: 30 }
			])
		).toBeNull();
		expect(
			checkShares([
				{ salesPersonId: 1, share: 50 },
				{ salesPersonId: 1, share: 50 }
			])
		).toBeNull();
		expect(equalShares(3).reduce((a, b) => a + b, 0)).toBeCloseTo(100, 5);
	});
	it('fills in missing settings with the defaults', () => {
		const s = commissionSettings({ split: true, earnWhen: 'nonsense' });
		expect(s.split).toBe(true);
		expect(s.staff).toBe(true);
		expect(s.earnWhen).toBe('sold');
	});
});
