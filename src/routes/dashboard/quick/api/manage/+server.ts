import { json } from '@sveltejs/kit';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { requirePermission } from '@nahu/admin-kit/server/permissions';
import { StockError } from '$lib/server/stock/errors';
import { manageQuick } from '$lib/server/quick';
import { quickManageSchema } from '$lib/schemas/quick';
import { m } from '$lib/paraglide/messages.js';

/** Counting, adding stock, pricing and adding items: online only, each an ordinary change. */
export const POST = async (event) => {
	requirePermission(event.locals, 'sales.record');
	const body = await event.request.json().catch(() => null);
	const parsed = quickManageSchema.safeParse(body);
	if (!parsed.success) return json({ ok: false, error: m.quick_err_form() }, { status: 400 });
	try {
		const done = await manageQuick(event, parsed.data);
		return json({ ok: true, ...done });
	} catch (err) {
		if (err instanceof StockError || err instanceof WriteRefused) {
			return json({ ok: false, error: err.message }, { status: 400 });
		}
		throw err;
	}
};
