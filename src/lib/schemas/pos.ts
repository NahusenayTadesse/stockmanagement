import { z } from 'zod/v4';
import { m } from '$lib/paraglide/messages.js';

/** What the till sends when a sale is completed. */
export const checkoutPayload = z.object({
	requestKey: z.uuid(),
	customerId: z.number().int().positive().nullable().default(null),
	note: z.string().trim().max(255).nullable().default(null),
	/** Text the receipt to this number (a walk-in who asked for it). Empty: none. */
	smsTo: z.string().trim().max(30).nullable().default(null),
	/** Who gets the credit for the sale. Optional. */
	salesPersonId: z.number().int().positive().nullable().default(null),
	/** A promo code typed at the sale. Optional. */
	promoCode: z.string().trim().max(40).nullable().default(null),
	/** A sale shared by several people: each one's share, in percent. */
	shares: z
		.array(
			z.object({
				salesPersonId: z.number().int().positive(),
				share: z.number().positive().max(100)
			})
		)
		.max(10)
		.default([]),
	lines: z
		.array(
			z.object({
				itemId: z.number().int().positive(),
				uomId: z.number().int().positive(),
				quantity: z.number().positive().max(1_000_000),
				unitPrice: z.number().min(0),
				serials: z.array(z.string().trim().min(1).max(60)).max(500).default([]),
				/** The seller has the goods though the system shows too few: add what is missing. */
				addMissing: z.boolean().default(false),
				/** With `addMissing`, on an item with expiry dates: the date on the goods found. */
				expiryDate: z.iso.date().nullable().default(null)
			})
		)
		.min(1, { error: () => m.sales_err_cart_empty() })
		.max(300),
	payments: z
		.array(
			z.object({
				methodId: z.number().int().positive(),
				amount: z.number().min(0),
				reference: z.string().trim().max(100).default('')
			})
		)
		.max(10)
});
export type CheckoutPayload = z.infer<typeof checkoutPayload>;
