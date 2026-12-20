/**
 * Sales people, promo codes and commission: the rules, worked out the same way in the browser
 * (the calculator, the sale screen) and on the server (posting, the statement). Plain functions
 * over plain rows — no database here.
 */
import { cents, round4 } from '$lib/money';
import type { COMMISSION_BASES } from '$lib/constants';

export type CommissionBasis = (typeof COMMISSION_BASES)[number];

/**
 * How sales people and commission work for one business — each a choice it makes on the
 * Commission settings, never decided for it.
 */
export type CommissionSettings = {
	/** Staff with a login may be sales people. */
	staff: boolean;
	/** Brokers, agents and others from outside may be sales people. */
	outsiders: boolean;
	/**
	 * Nobody picked at a sale: whoever recorded it gets the credit, when they are a sales person.
	 * Off: a sale with nobody picked earns nobody anything.
	 */
	creditRecorder: boolean;
	/**
	 * When commission on a sale on credit may be paid: at once (`sold`), or once the customer has
	 * paid for the sale (`paid`). A cash sale is paid at once either way.
	 */
	earnWhen: 'sold' | 'paid';
	/** Several people may share one sale, each with a share. */
	split: boolean;
	/** The sale screens show the sales person and promo code fields open, rather than behind a link. */
	showAtSale: boolean;
	/** Promo codes are used. Off: only the sales person picker. */
	promoCodes: boolean;
	/** Each sales person's sales and commission show on their own page (My sales). */
	ownPage: boolean;
	/** Text an outsider when their promo code is used (needs SMS). */
	textOnUse: boolean;
	/** The sales person's name is printed on the receipt. */
	onReceipt: boolean;
	/** Tax withheld from what is paid to outsiders, in percent. Empty: none. */
	withholdPercent: number | null;
	/** Withholding applies when one payout is at least this much (birr). */
	withholdOver: number;
};

export const DEFAULT_COMMISSION_SETTINGS: CommissionSettings = {
	staff: true,
	outsiders: true,
	creditRecorder: true,
	earnWhen: 'sold',
	split: false,
	showAtSale: true,
	promoCodes: true,
	ownPage: true,
	textOnUse: false,
	onReceipt: true,
	withholdPercent: null,
	withholdOver: 3000
};

/** A business's settings as stored, with anything missing at its default. */
export function commissionSettings(stored: unknown): CommissionSettings {
	const s = (stored && typeof stored === 'object' ? stored : {}) as Partial<CommissionSettings>;
	const out = { ...DEFAULT_COMMISSION_SETTINGS };
	for (const key of Object.keys(out) as (keyof CommissionSettings)[]) {
		if (s[key] !== undefined && s[key] !== null) (out as Record<string, unknown>)[key] = s[key];
	}
	if (s.withholdPercent === null) out.withholdPercent = null;
	if (out.earnWhen !== 'paid') out.earnWhen = 'sold';
	return out;
}

// ── Rules ─────────────────────────────────────────────────────────────────────────────────────

export type RuleRow = {
	id: number;
	salesPersonId: number | null;
	itemId: number | null;
	categoryId: number | null;
	basis: CommissionBasis;
	rate: number;
	validFrom: string | null;
	validTo: string | null;
	isActive?: boolean;
};

/** How specific a rule is: a product beats a category beats everything; then a person beats everyone. */
export function specificity(rule: Pick<RuleRow, 'salesPersonId' | 'itemId' | 'categoryId'>) {
	return (rule.itemId ? 4 : rule.categoryId ? 2 : 0) + (rule.salesPersonId ? 1 : 0);
}

/**
 * The rule a sale line earns by: of the active rules that match the person, the item (or its
 * category) and the day, the most specific; for two as specific, the one that started later,
 * then the newer one. Null: no rule, so no commission.
 */
export function ruleFor<R extends RuleRow>(
	rules: readonly R[],
	line: { salesPersonId: number; itemId: number; categoryId: number | null; day: string }
): R | null {
	let best: R | null = null;
	for (const r of rules) {
		if (r.isActive === false) continue;
		if (r.salesPersonId !== null && r.salesPersonId !== line.salesPersonId) continue;
		if (r.itemId !== null && r.itemId !== line.itemId) continue;
		if (r.itemId === null && r.categoryId !== null && r.categoryId !== line.categoryId) continue;
		if (r.validFrom && line.day < r.validFrom) continue;
		if (r.validTo && line.day > r.validTo) continue;
		if (!best) {
			best = r;
			continue;
		}
		const a = specificity(r);
		const b = specificity(best);
		if (
			a > b ||
			(a === b && (r.validFrom ?? '') > (best.validFrom ?? '')) ||
			(a === b && (r.validFrom ?? '') === (best.validFrom ?? '') && r.id > best.id)
		) {
			best = r;
		}
	}
	return best;
}

/**
 * What a line earns under a rule: a percent of the sale before VAT, a percent of the profit (never
 * below nothing: a line sold at a loss earns no commission, and takes none away), or a fixed
 * amount per unit sold. `share` is this person's part of a shared sale, in percent.
 */
export function commissionOf(
	rule: Pick<RuleRow, 'basis' | 'rate'> | null,
	line: { sales: number; cost: number; quantity: number },
	share = 100
): number {
	if (!rule) return 0;
	const part = share / 100;
	switch (rule.basis) {
		case 'sale':
			return cents((line.sales * rule.rate * part) / 100);
		case 'profit':
			return cents((Math.max(0, line.sales - line.cost) * rule.rate * part) / 100);
		case 'fixed':
			return cents(line.quantity * rule.rate * part);
		default:
			return 0;
	}
}

/**
 * What a return takes back: the same share of what the sale line earned as the share of the line
 * returned — whatever the rate is today.
 */
export function takenBack(earned: number, soldQuantity: number, returnedQuantity: number) {
	if (!(soldQuantity > 0)) return 0;
	return -cents((earned * Math.min(returnedQuantity, soldQuantity)) / soldQuantity);
}

// ── Monthly bonus ─────────────────────────────────────────────────────────────────────────────

export type TierRow = {
	id: number;
	salesPersonId: number | null;
	threshold: number;
	bonusPercent: number | null;
	bonusAmount: number | null;
	isActive?: boolean;
};

/** The tiers that apply to a person: their own when they have any, else the business's. */
export function tiersFor<T extends TierRow>(tiers: readonly T[], salesPersonId: number): T[] {
	const live = tiers.filter((t) => t.isActive !== false);
	const own = live.filter((t) => t.salesPersonId === salesPersonId);
	return (own.length ? own : live.filter((t) => t.salesPersonId === null)).sort(
		(a, b) => a.threshold - b.threshold
	);
}

/** A month's bonus: the highest tier the month's sales reached, or nothing. */
export function bonusFor(tiers: readonly TierRow[], monthSales: number) {
	let reached: TierRow | null = null;
	for (const t of tiers) if (monthSales >= t.threshold) reached = t;
	if (!reached) return { tier: null, amount: 0 };
	const amount =
		reached.bonusAmount !== null && reached.bonusAmount > 0
			? cents(reached.bonusAmount)
			: cents((monthSales * (reached.bonusPercent ?? 0)) / 100);
	return { tier: reached, amount };
}

/** The next tier up from a month's sales, and how much more it takes: for a progress bar. */
export function nextTier(tiers: readonly TierRow[], monthSales: number) {
	const next = tiers.find((t) => t.threshold > monthSales);
	return next ? { tier: next, toGo: cents(next.threshold - monthSales) } : null;
}

// ── Promo codes ───────────────────────────────────────────────────────────────────────────────

/** A code as kept: trimmed, upper case, no spaces. */
export function normalCode(code: string) {
	return code.trim().toUpperCase().replace(/\s+/g, '');
}

/** A code made from a name: `ABEL` + a number, short enough to say over the phone. */
export function suggestCode(name: string, taken: readonly string[] = []) {
	// The first name: "Abel Tesfaye" → ABEL10, easy to say over the phone.
	const letters =
		normalCode(name.trim().split(/\s+/)[0] ?? '')
			.replace(/[^A-Z0-9]/g, '')
			.slice(0, 8) || 'SALE';
	for (let n = 10; n < 1000; n++) {
		const code = `${letters}${n}`;
		if (!taken.includes(code)) return code;
	}
	return `${letters}${Date.now() % 100000}`;
}

export type PromoRow = {
	id: number;
	code: string;
	salesPersonId: number | null;
	discountPercent: number | null;
	validFrom: string | null;
	validTo: string | null;
	maxUses: number | null;
	isActive: boolean;
	/** Sales that used it so far. */
	uses: number;
};

export type PromoProblem = 'unknown' | 'off' | 'early' | 'expired' | 'used_up';

/** Why a code cannot be used today, or null when it can. */
export function promoProblem(
	code: Omit<PromoRow, 'id' | 'code' | 'salesPersonId' | 'discountPercent'> | null | undefined,
	today: string
): PromoProblem | null {
	if (!code) return 'unknown';
	if (!code.isActive) return 'off';
	if (code.validFrom && today < code.validFrom) return 'early';
	if (code.validTo && today > code.validTo) return 'expired';
	if (code.maxUses !== null && code.uses >= code.maxUses) return 'used_up';
	return null;
}

/** A price with the code's discount taken off. */
export function promoPrice(price: number, discountPercent: number | null | undefined) {
	if (!discountPercent) return price;
	return round4(price * (1 - discountPercent / 100));
}

// ── Shares ────────────────────────────────────────────────────────────────────────────────────

export type Share = { salesPersonId: number; share: number };

/** Shares that add up to 100, each over 0 and each person once; null when they do not. */
export function checkShares(shares: readonly Share[]): Share[] | null {
	const seen = new Set<number>();
	for (const s of shares) {
		if (!(s.share > 0) || seen.has(s.salesPersonId)) return null;
		seen.add(s.salesPersonId);
	}
	const total = shares.reduce((sum, s) => sum + s.share, 0);
	return Math.abs(total - 100) < 0.01 ? [...shares] : null;
}

/** `count` equal shares that add up to exactly 100. */
export function equalShares(count: number) {
	if (count <= 0) return [];
	const each = Math.floor((100 / count) * 100) / 100;
	const shares = Array.from({ length: count }, () => each);
	shares[0] = round4(100 - each * (count - 1));
	return shares;
}
