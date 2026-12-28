import { json } from '@sveltejs/kit';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import { requirePermission } from '@nahu/admin-kit/server/permissions';
import { StockError } from '$lib/server/stock/errors';
import { afterSale } from '$lib/server/afterSale';
import { orgIdOf } from '$lib/server/tenant';
import { postedReceipts, recordQuickSale } from '$lib/server/quick';
import { quickSaleSchema } from '$lib/schemas/quick';
import { m } from '$lib/paraglide/messages.js';

/**
 * A sale from a phone: the sale as JSON (`payload`) and, for a transfer, its screenshot
 * (`receipt_0`). A 400 means the server will never take it as it is; anything else, the phone
 * keeps and sends again — the same sale sent twice is made once.
 */
export const POST = async (event) => {
	requirePermission(event.locals, 'sales.record');
	const data = await event.request.formData().catch(() => null);
	let input;
	try {
		input = quickSaleSchema.parse(JSON.parse(String(data?.get('payload'))));
	} catch {
		return json({ ok: false, error: m.sales_err_sale_unreadable() }, { status: 400 });
	}
	const receipts = postedReceipts(data!);
	if (typeof receipts === 'string') return json({ ok: false, error: receipts }, { status: 400 });
	try {
		const { sale, replayed } = await recordQuickSale(event, input, receipts);
		// The fiscal receipt and e-invoice, if the business has them: once, not on a replay.
		if (!replayed) {
			await afterSale(orgIdOf(event.locals), sale.documentId, { userId: event.locals.user!.id });
		}
		return json({ ok: true, number: sale.number, total: sale.total, replayed });
	} catch (err) {
		if (err instanceof StockError || err instanceof WriteRefused) {
			return json({ ok: false, error: err.message }, { status: 400 });
		}
		throw err;
	}
};
