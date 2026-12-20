import { z } from 'zod/v4';
import { m } from '$lib/paraglide/messages.js';
import { day, optionalDay } from '$lib/schemas/common';
import { COMMISSION_BASES } from '$lib/constants';

/** Birr, optional: empty is "none". */
const optionalAmount = z
	.number()
	.min(0, { error: () => m.sales_cannot_be_negative() })
	.max(999_999_999_999)
	.nullable()
	.default(null);

/**
 * A sales person: staff (a login picked) or someone from outside (a name and phone). `id` 0 is a
 * new one. A new one may get a promo code at once.
 */
export const salesPersonSave = z
	.object({
		id: z.coerce.number().int().min(0).default(0),
		/** Staff: their login. Empty: from outside the business. */
		userId: z.string().trim().max(255).default(''),
		name: z.string().trim().max(160).default(''),
		phone: z.string().trim().max(40).default(''),
		monthlyTarget: optionalAmount,
		tin: z.string().trim().max(20).default(''),
		note: z.string().trim().max(255).default(''),
		isActive: z.boolean().default(true),
		/** A new person: their promo code, made with them. Empty: none. */
		code: z.string().trim().max(40).default(''),
		codeDiscount: z.number().min(0).max(100).nullable().default(null),
		/** A new person: their own commission rate on every product, in percent of the sale. */
		rate: z.number().min(0).max(100).nullable().default(null)
	})
	.refine((v) => v.userId !== '' || v.name !== '', {
		path: ['name'],
		error: () => m.commission_v_name()
	});

/** A promo code. `id` 0 is a new one. */
export const promoCodeSave = z.object({
	id: z.coerce.number().int().min(0).default(0),
	code: z
		.string()
		.trim()
		.min(2, { error: () => m.commission_v_code() })
		.max(40)
		.regex(/^[A-Za-z0-9_-]+$/, { error: () => m.commission_v_code_letters() }),
	/** 0 = nobody: the code only gives a discount. */
	salesPersonId: z.coerce.number().int().min(0).default(0),
	discountPercent: z
		.number()
		.min(0)
		.max(100, { error: () => m.commission_v_percent() })
		.nullable()
		.default(null),
	validFrom: optionalDay,
	validTo: optionalDay,
	maxUses: z.number().int().min(1).nullable().default(null),
	note: z.string().trim().max(255).default(''),
	isActive: z.boolean().default(true)
});

export const RULE_SCOPES = ['all', 'category', 'item'] as const;

/** A commission rate: for whom, on what, how it is worked out, and from when. */
export const ruleSave = z
	.object({
		id: z.coerce.number().int().min(0).default(0),
		/** 0 = everyone. */
		salesPersonId: z.coerce.number().int().min(0).default(0),
		scope: z.enum(RULE_SCOPES).default('all'),
		itemId: z.coerce.number().int().min(0).default(0),
		categoryId: z.coerce.number().int().min(0).default(0),
		basis: z.enum(COMMISSION_BASES).default('sale'),
		rate: z
			.number({ error: () => m.commission_v_rate() })
			.min(0, { error: () => m.commission_v_rate() })
			.max(999_999_999)
			.default(0),
		validFrom: optionalDay,
		validTo: optionalDay,
		note: z.string().trim().max(255).default(''),
		isActive: z.boolean().default(true)
	})
	.refine((v) => v.scope !== 'item' || v.itemId > 0, {
		path: ['itemId'],
		error: () => m.commission_v_item()
	})
	.refine((v) => v.scope !== 'category' || v.categoryId > 0, {
		path: ['categoryId'],
		error: () => m.commission_v_category()
	})
	.refine((v) => v.basis === 'fixed' || v.basis === 'none' || v.rate <= 100, {
		path: ['rate'],
		error: () => m.commission_v_percent()
	})
	.refine((v) => !v.validFrom || !v.validTo || v.validFrom <= v.validTo, {
		path: ['validTo'],
		error: () => m.commission_v_dates()
	});

/** A monthly bonus tier. */
export const tierSave = z.object({
	id: z.coerce.number().int().min(0).default(0),
	salesPersonId: z.coerce.number().int().min(0).default(0),
	threshold: z
		.number({ error: () => m.commission_v_threshold() })
		.positive({ error: () => m.commission_v_threshold() })
		.max(999_999_999_999),
	bonusKind: z.enum(['percent', 'amount']).default('amount'),
	bonus: z
		.number({ error: () => m.commission_v_bonus() })
		.positive({ error: () => m.commission_v_bonus() })
		.max(999_999_999_999),
	isActive: z.boolean().default(true)
});

/** A rule, a tier or a code taken away. */
export const removeById = z.object({ id: z.coerce.number().int().positive() });

/** The business's choices (see `CommissionSettings`). */
export const settingsSave = z.object({
	staff: z.boolean().default(true),
	outsiders: z.boolean().default(true),
	creditRecorder: z.boolean().default(true),
	earnWhen: z.enum(['sold', 'paid']).default('sold'),
	split: z.boolean().default(false),
	showAtSale: z.boolean().default(true),
	promoCodes: z.boolean().default(true),
	ownPage: z.boolean().default(true),
	textOnUse: z.boolean().default(false),
	onReceipt: z.boolean().default(true),
	withholdPercent: z.number().min(0).max(100).nullable().default(null),
	withholdOver: z.number().min(0).default(3000)
});

/** Paying one person what they are owed up to a day. */
export const commissionPay = z.object({
	salesPersonId: z.coerce
		.number()
		.int()
		.positive({ error: () => m.commission_err_no_person() }),
	upTo: day,
	methodId: z.coerce
		.number()
		.int()
		.positive({ error: () => m.sales_err_choose_method() }),
	occurredOn: day,
	reference: z.string().trim().max(100).default('')
});

/** A correction by hand. */
export const commissionAdjust = z.object({
	salesPersonId: z.coerce
		.number()
		.int()
		.positive({ error: () => m.commission_err_no_person() }),
	amount: z.number({ error: () => m.commission_err_amount() }).refine((n) => n !== 0, {
		error: () => m.commission_err_amount()
	}),
	earnedOn: day,
	note: z
		.string()
		.trim()
		.min(2, { error: () => m.commission_v_reason() })
		.max(255)
});

/** Who a posted sale is credited to: one person (0 = nobody), or shares. */
export const saleRecredit = z.object({
	salesPersonId: z.coerce.number().int().min(0).default(0),
	/** `[{ salesPersonId, share }]` as JSON, for a shared sale. Empty: one person. */
	shares: z.string().max(2000).default('')
});

/** Parses posted shares, keeping only well-formed ones. */
export function parseShares(text: string) {
	if (!text) return [];
	try {
		const raw = JSON.parse(text);
		if (!Array.isArray(raw)) return [];
		return raw
			.map((r) => ({ salesPersonId: Number(r?.salesPersonId), share: Number(r?.share) }))
			.filter((r) => Number.isInteger(r.salesPersonId) && r.salesPersonId > 0 && r.share > 0);
	} catch {
		return [];
	}
}

/** A customer made a referrer, from their page: their code, its discount, their rate. */
export const referrerMake = z.object({
	code: z
		.string()
		.trim()
		.min(2, { error: () => m.commission_v_code() })
		.max(40)
		.regex(/^[A-Za-z0-9_-]+$/, { error: () => m.commission_v_code_letters() }),
	discountPercent: z.number().min(0).max(100).nullable().default(null),
	rate: z.number().min(0).max(100).nullable().default(null)
});
