import { error } from '@sveltejs/kit';
import { addLocalDays, localToday } from '@nahu/admin-kit/time';
import { orgIdOf } from '$lib/server/tenant';
import { methodLedger } from '$lib/server/balances';
import { datePresets } from '$lib/server/transactions';
import { m } from '$lib/paraglide/messages.js';
import type { PageServerLoad } from './$types';

const isDay = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** One method's book: what it held before the period, each movement, and what it holds after. */
export const load: PageServerLoad = async ({ locals, params, url }) => {
	const today = localToday();
	const from = url.searchParams.get('from');
	const to = url.searchParams.get('to');
	const period = {
		from: isDay(from) ? from : addLocalDays(today, -29),
		to: isDay(to) ? to : today
	};
	if (period.from > period.to) [period.from, period.to] = [period.to, period.from];

	const ledger = await methodLedger(orgIdOf(locals), Number(params.id), period);
	if (!ledger) error(404, m.sales_err_choose_method());
	return { ledger, period, presets: datePresets(today) };
};
