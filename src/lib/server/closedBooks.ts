/**
 * Whether a day is in a closed month (Settings → Close the books). Apart from `books.ts` so the
 * stock posting code, which the seed scripts run under plain Node, can ask without importing the
 * kit's form code.
 */
import { eq } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { organization } from '$lib/server/db/schema';
import { ethiopianDay } from '$lib/format';
import { m } from '$lib/paraglide/messages.js';

type Reader = Pick<typeof db, 'select'>;

/** The last closed day, or null when nothing is closed. */
export async function closedUntil(orgId: number, reader: Reader = db): Promise<string | null> {
	const [row] = await reader
		.select({ until: organization.booksClosedUntil })
		.from(organization)
		.where(eq(organization.id, orgId));
	return row?.until ?? null;
}

/** Why nothing dated `day` may change, or null when its month is open. */
export async function closedReason(orgId: number, day: string, reader: Reader = db) {
	const until = await closedUntil(orgId, reader);
	if (!until || day > until) return null;
	return m.books_closed_refusal({ date: ethiopianDay(day), until: ethiopianDay(until) });
}
