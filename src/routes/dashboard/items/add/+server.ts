import { json } from '@sveltejs/kit';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { requirePermission } from '@nahu/admin-kit/server/permissions';
import { StockError } from '$lib/server/stock/errors';
import { manageQuick } from '$lib/server/quick';
import { quickNewItemSchema } from '$lib/schemas/quick';
import { m } from '$lib/paraglide/messages.js';

/**
 * The short way to add an item (Items → Add an item, for a business on the Quick store): a name, a
 * buying and a selling price and how many there are — the same as in the Quick store, so the item
 * is an ordinary one however it was added.
 */
export const POST = async (event) => {
	requirePermission(event.locals, 'items.manage');
	const parsed = quickNewItemSchema.safeParse(await event.request.json().catch(() => null));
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
