import { json } from '@sveltejs/kit';
import { z } from 'zod/v4';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { requirePermission } from '@nahu/admin-kit/server/permissions';
import { StockError } from '$lib/server/stock/errors';
import { removeQuickSale } from '$lib/server/quick';
import { m } from '$lib/paraglide/messages.js';

const schema = z.object({
	saleId: z.number().int().positive(),
	reason: z.string().trim().max(200)
});

/** Takes back a sale that should not have been made. Online only: it changes stock and money. */
export const POST = async (event) => {
	requirePermission(event.locals, 'sales.record');
	const parsed = schema.safeParse(await event.request.json().catch(() => null));
	if (!parsed.success) return json({ ok: false, error: m.quick_err_form() }, { status: 400 });
	try {
		await removeQuickSale(event, parsed.data.saleId, parsed.data.reason);
		return json({ ok: true });
	} catch (err) {
		if (err instanceof StockError || err instanceof WriteRefused) {
			return json({ ok: false, error: err.message }, { status: 400 });
		}
		throw err;
	}
};
