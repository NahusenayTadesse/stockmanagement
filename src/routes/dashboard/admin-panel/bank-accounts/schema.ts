import { z } from 'zod/v4';
import { m } from '$lib/paraglide/messages.js';

/** A bank account or wallet the shop is paid into: a payment method that is not cash. */
export const add = z.object({
	name: z
		.string()
		.trim()
		.min(2, { error: () => m.admin_v_enter_name() })
		.max(60),
	kind: z.enum(['bank', 'mobile_money']).default('bank'),
	accountHolder: z.string().trim().max(100).default(''),
	accountNumber: z.string().trim().min(3).max(60),
	sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
	status: z.boolean().default(true)
});
export const edit = add.extend({ id: z.coerce.number() });
