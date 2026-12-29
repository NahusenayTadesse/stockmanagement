import { loadEditReply, saveEditReply } from '$lib/server/saleEdit';

/** Opens a sale for correction, and saves the correction. Used by the sales list and the sale's page. */
export const GET = (event) => loadEditReply(event);
export const POST = (event) => saveEditReply(event);
