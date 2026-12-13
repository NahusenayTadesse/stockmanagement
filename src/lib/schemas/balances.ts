import { z } from 'zod/v4';
import { m } from '$lib/paraglide/messages.js';
import { day } from '$lib/schemas/common';
import { attachment } from '$lib/schemas/transactions';

/** Money moved between two of the business's own methods (Money → Balances → Move money). */
export const moveSchema = z.object({
	fromId: z.coerce
		.number()
		.int()
		.positive({ error: () => m.balances_v_from() }),
	toId: z.coerce
		.number()
		.int()
		.positive({ error: () => m.balances_v_to() }),
	amount: z
		.number({ error: () => m.sales_enter_amount() })
		.positive({ error: () => m.sales_enter_amount() })
		.max(999_999_999_999),
	occurredOn: day,
	reference: z.string().trim().max(100).default(''),
	description: z.string().trim().max(255).default(''),
	/** 0 = the whole business. */
	branchId: z.coerce.number().int().min(0).default(0),
	/** The deposit slip or the transfer confirmation. */
	file: attachment.optional()
});
