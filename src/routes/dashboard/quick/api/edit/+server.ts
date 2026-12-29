import { requirePermission } from '@nahu/admin-kit/server/permissions';
import { loadEditReply, saveEditReply } from '$lib/server/saleEdit';

/**
 * The Quick store's way to correct a sale: online only, since it changes stock and money. A sale
 * already made on a phone is never refused for want of stock, so what is missing is brought in.
 */
export const GET = (event) => {
	requirePermission(event.locals, 'sales.record');
	return loadEditReply(event);
};
export const POST = (event) => {
	requirePermission(event.locals, 'sales.record');
	return saveEditReply(event, true);
};
