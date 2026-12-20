/**
 * Commission in words: how a rate reads, what it is for, and the names of the kinds of entry.
 * Read when drawn, so they follow the viewer's language.
 */
import { formatETB } from '@nahu/admin-kit/global';
import { choices, labels } from '$lib/format';
import { m } from '$lib/paraglide/messages.js';
import type { CommissionBasis } from '$lib/commissions';

export const BASIS_CHOICES = () =>
	choices<CommissionBasis>([
		['sale', m.commission_basis_sale],
		['profit', m.commission_basis_profit],
		['fixed', m.commission_basis_fixed],
		['none', m.commission_basis_none]
	]);

export const ENTRY_KIND_LABELS = () =>
	labels({
		sale: m.commission_kind_sale,
		return: m.commission_kind_return,
		bonus: m.commission_kind_bonus,
		adjustment: m.commission_kind_adjustment
	});

/** "5% of the sale", "3% of the profit", "300 ETB per pcs", "No commission". */
export function rateText(
	rule: { basis: CommissionBasis | string | null; rate: number | null },
	unit?: string | null
) {
	const rate = Number(rule.rate ?? 0);
	switch (rule.basis) {
		case 'sale':
			return m.commission_rate_sale({ rate });
		case 'profit':
			return m.commission_rate_profit({ rate });
		case 'fixed':
			return unit
				? m.commission_rate_fixed_unit({ amount: formatETB(rate), unit })
				: m.commission_rate_fixed({ amount: formatETB(rate) });
		default:
			return m.commission_rate_none();
	}
}

/** What a rule is for: "Everything", "Phones (category)", "iPhone 13". */
export function ruleWhat(rule: { item: string | null; category: string | null }) {
	if (rule.item) return rule.item;
	if (rule.category) return m.commission_rule_category({ name: rule.category });
	return m.commission_rule_everything();
}

/** Whom a rule is for: a person, or everyone. */
export const ruleWho = (rule: { person: string | null }) =>
	rule.person ?? m.commission_rule_everyone();

/** A bonus tier in words: "From 100,000 ETB a month: 2,000 ETB" or "…: 1% of the month's sales". */
export function tierText(tier: {
	threshold: number;
	bonusPercent: number | null;
	bonusAmount: number | null;
}) {
	const bonus = tier.bonusAmount
		? formatETB(tier.bonusAmount)
		: m.commission_tier_percent({ percent: Number(tier.bonusPercent ?? 0) });
	return m.commission_tier_text({ threshold: formatETB(tier.threshold), bonus });
}
