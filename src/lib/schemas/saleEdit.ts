/** Correcting a sale already made. Client-safe: the dialog and the server read the same shape. */
import { z } from 'zod/v4';

export const saleEditSchema = z.object({
	saleId: z.number().int().positive(),
	/** Why: kept with the audit trail and on the sale taken back. */
	reason: z.string().trim().min(3).max(150),
	date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	customerId: z.number().int().positive().nullable(),
	lines: z
		.array(
			z.object({
				itemId: z.number().int().positive(),
				uomId: z.number().int().positive(),
				quantity: z.number().positive().max(1_000_000),
				/** Before tax, per unit. */
				unitPrice: z.number().min(0).max(100_000_000)
			})
		)
		.min(1)
		.max(100),
	methodId: z.number().int().positive().nullable(),
	/** Paid in full, whatever the total comes to once tax is added. Otherwise `paid` is what was. */
	paidInFull: z.boolean(),
	paid: z.number().min(0).max(1_000_000_000).default(0),
	reference: z.string().trim().max(120).default(''),
	note: z.string().trim().max(255).default('')
});
export type SaleEditInput = z.infer<typeof saleEditSchema>;
