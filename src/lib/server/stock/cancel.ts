import { and, eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { stockDocument } from '$lib/server/db/schema';
import { releaseQuote } from '$lib/server/reservations';
import { closePendingFor } from '$lib/server/approvals';

/**
 * Calls off a draft that will not be posted. Kept, not deleted, so its number range has no
 * mystery gaps. Returns false when it was no longer a draft by the time it was reached.
 */
export async function cancelDraft(
	doc: Pick<typeof stockDocument.$inferSelect, 'id' | 'orgId' | 'type' | 'quoteId'>,
	userId: string | undefined
) {
	const cancelled = await db.transaction(async (tx) => {
		const [result] = await tx
			.update(stockDocument)
			.set({ status: 'cancelled', updatedBy: userId })
			.where(and(eq(stockDocument.id, doc.id), eq(stockDocument.status, 'draft')));
		if (!result.affectedRows) return false;
		// A sale made from a proforma is not going ahead: nothing is held for it any more.
		if (doc.type === 'issue' && doc.quoteId) await releaseQuote(tx, doc.quoteId);
		return true;
	});
	// Nothing left to approve.
	if (cancelled && doc.type === 'adjustment') {
		await closePendingFor(doc.orgId, { kind: 'adjustment', documentId: doc.id });
	}
	return cancelled;
}
