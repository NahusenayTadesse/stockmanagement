import { getLocale } from '$lib/paraglide/runtime';
import { m } from '$lib/paraglide/messages.js';
import type { Quote } from '$lib/quick';

/** The Amharic name in the Amharic interface, where the item has one. */
export const nameOf = (i: { name: string; nameAm: string | null }) =>
	getLocale() === 'am' && i.nameAm ? i.nameAm : i.name;

/** A number typed on a phone: a comma may stand for the point. Empty or unreadable: NaN. */
export const toNum = (text: string | number | null | undefined) => {
	const t = String(text ?? '')
		.trim()
		.replace(',', '.');
	return t === '' ? NaN : Number(t);
};

/** A count or quantity as shown: no trailing zeros. */
export const shown = (n: number) => String(Math.round(n * 10000) / 10000);

/** What the store's `manage` said, in the viewer's language. */
export function errorText(error: string) {
	if (error === 'needs_connection') return m.quick_needs_connection();
	if (error === 'signed_out') return m.quick_signed_out_short();
	if (error === 'failed') return m.quick_try_again();
	return error;
}

/** Why a line cannot be sold yet. */
export function problemOf(q: Extract<Quote, { ok: false }>, wholesaleMin: number) {
	return {
		empty: m.quick_problem_empty(),
		no_price: m.quick_problem_no_price(),
		no_wholesale: m.quick_problem_no_wholesale(),
		below_min: m.quick_problem_below_min({ min: wholesaleMin })
	}[q.reason];
}
