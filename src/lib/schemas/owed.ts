import { z } from 'zod/v4';
import { m } from '$lib/paraglide/messages.js';
import { day } from '$lib/schemas/common';

/** Rows picked on a list, posted as "4,9,12". */
const ids = z
	.string()
	.trim()
	.regex(/^\d+(,\d+)*$/, { error: () => m.tax_pick_rows() });

/** Where the money came from, when and its reference: what every payment here asks. */
const payment = {
	methodId: z.coerce
		.number()
		.int()
		.positive({ error: () => m.sales_err_choose_method() }),
	occurredOn: day,
	reference: z.string().trim().max(100).default('')
};

/** Withholding paid on to the tax office (Money → Tax to pay). */
export const withholdingPay = z.object({ ids, ...payment });

/** VAT or TOT for one Ethiopian month. */
export const monthTaxPay = z.object({
	taxKind: z.enum(['vat', 'tot']),
	taxMonth: z.string().regex(/^\d{4}-\d{2}$/, { error: () => m.tax_pick_month() }),
	amount: z
		.number({ error: () => m.sales_enter_amount() })
		.positive({ error: () => m.sales_enter_amount() })
		.max(999_999_999_999),
	...payment
});

/** A staff member paid back for expenses they paid themselves (Expenses → Owed to staff). */
export const reimbursePay = z.object({
	userId: z
		.string()
		.trim()
		.min(1, { error: () => m.reimburse_err_person() }),
	ids,
	...payment
});

/** "4,9,12" as numbers. */
export const idList = (text: string) => text.split(',').map(Number).filter(Number.isInteger);
