import { z } from 'zod/v4';
import { PAYMENT_KINDS } from '$lib/constants';
import { m } from '$lib/paraglide/messages.js';
import { optionalDay } from '$lib/schemas/common';

export const add = z.object({
	name: z
		.string()
		.trim()
		.min(2, { error: () => m.admin_v_enter_name() })
		.max(60),
	kind: z.enum(PAYMENT_KINDS).default('other'),
	accountNumber: z.string().trim().max(60).default(''),
	/** What it held on `openingDate`: the start of its balance (Money → Balances). */
	openingBalance: z.coerce.number().min(-999_999_999_999).max(999_999_999_999).default(0),
	/** Empty: every payment through it counts. */
	openingDate: optionalDay,
	status: z.boolean().default(true)
});
export const edit = add.extend({ id: z.coerce.number() });
