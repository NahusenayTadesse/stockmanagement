import { z } from 'zod/v4';
import { m } from '$lib/paraglide/messages.js';
import { day } from '$lib/schemas/common';
import { attachment } from '$lib/schemas/transactions';

/**
 * An expense as the Expenses screen asks for it: how much, what for and when, then the rest only
 * if the person wants to say it. One form for recording, correcting and recording again — `id` 0
 * is a new one. It is a transaction (money out, purpose `expense`) underneath.
 */
export const expenseSave = z.object({
	id: z.coerce.number().int().min(0).default(0),
	amount: z
		.number({ error: () => m.sales_enter_amount() })
		.positive({ error: () => m.sales_enter_amount() })
		.max(999_999_999_999),
	expenseCategoryId: z.coerce
		.number()
		.int()
		.positive({ error: () => m.expenses_v_category() }),
	occurredOn: day,
	/** 0 = not said. */
	paymentMethodId: z.coerce.number().int().min(0).default(0),
	party: z.string().trim().max(160).default(''),
	description: z.string().trim().max(255).default(''),
	reference: z.string().trim().max(100).default(''),
	receiptNumber: z.string().trim().max(60).default(''),
	/** 0 = the whole business. */
	branchId: z.coerce.number().int().min(0).default(0),
	/** A staff member who paid it from their own pocket; empty: the business paid. */
	paidByUserId: z.string().trim().max(255).default(''),
	/** Recorded although it looks like one already recorded. */
	confirmDuplicate: z.boolean().default(false),
	/** A photo of the receipt. Only when recording: a correction leaves the files as they are. */
	file: attachment.optional()
});

/** Taking back an expense entered by mistake. It stays on the list, struck through. */
export const expenseVoid = z.object({
	id: z.coerce.number().int().positive(),
	reason: z
		.string()
		.trim()
		.min(3, { error: () => m.sales_void_why() })
		.max(255)
});

/** An expense category, on Settings → Expense categories and from a picker's "+ Create". */
export const expenseCategoryAdd = z.object({
	name: z
		.string()
		.trim()
		.min(2, { error: () => m.admin_v_enter_name() })
		.max(100),
	nameAm: z.string().trim().max(100).default(''),
	status: z.boolean().default(true)
});
export const expenseCategoryEdit = expenseCategoryAdd.extend({ id: z.coerce.number() });
