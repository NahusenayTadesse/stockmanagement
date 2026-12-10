import { z } from 'zod/v4';
import { WARRANTY_ACCENTS } from '$lib/constants';
import { m } from '$lib/paraglide/messages.js';

/** A warranty template as Settings edits it. No `id`: a new one. */
export const warrantySchema = z.object({
	id: z.coerce.number().int().positive().optional(),
	name: z
		.string()
		.trim()
		.min(2, { error: () => m.admin_v_enter_name() })
		.max(80),
	title: z
		.string()
		.trim()
		.min(2, { error: () => m.sales_warranty_v_title() })
		.max(120),
	body: z
		.string()
		.trim()
		.min(1, { error: () => m.sales_warranty_v_body() })
		.max(60_000),
	accent: z.enum(WARRANTY_ACCENTS).default('navy'),
	isDefault: z.boolean().default(false)
});
export type WarrantyForm = z.infer<typeof warrantySchema>;
