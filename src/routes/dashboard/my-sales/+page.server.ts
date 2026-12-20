import { localToday } from '@nahu/admin-kit/time';
import { db } from '$lib/server/db';
import { orgIdOf } from '$lib/server/tenant';
import {
	commissionPayments,
	commissionStatement,
	commissionTiers,
	periodOf,
	personEntries,
	promoCodes,
	salesPersonOfUser,
	salesPersonRow,
	settingsOf
} from '$lib/server/commissions';
import { monthName, monthRange, taxMonthOf } from '$lib/server/taxOwed';
import { bonusFor, nextTier, tiersFor } from '$lib/commissions';
import type { PageServerLoad } from './$types';

/**
 * My sales: a sales person's own page — this month against their target and the next bonus, what
 * they earned and are owed, and their codes to hand out. Only theirs, never anyone else's.
 */
export const load: PageServerLoad = async ({ locals, url }) => {
	const orgId = orgIdOf(locals);
	const settings = await settingsOf(orgId, db);
	if (!settings.ownPage) return { state: 'off' as const };
	const id = await salesPersonOfUser(orgId, locals.user!.id, db);
	const me = id ? await salesPersonRow(orgId, id) : null;
	if (!me) return { state: 'none' as const };

	const today = localToday();
	const month = monthRange(taxMonthOf(today));
	const period = periodOf(url.searchParams, today);
	const [thisMonth, statement, entries, payments, codes, tiers] = await Promise.all([
		commissionStatement(orgId, { from: month.from, to: today, today, salesPersonId: me.id }),
		commissionStatement(orgId, { ...period, today, salesPersonId: me.id }),
		personEntries(orgId, me.id, period),
		commissionPayments(orgId, me.id),
		promoCodes(orgId),
		commissionTiers(orgId)
	]);
	const monthRow = thisMonth.people[0];
	const myTiers = tiersFor(
		tiers.filter((t) => t.isActive),
		me.id
	);
	const monthSales = monthRow?.sales ?? 0;
	return {
		state: 'mine' as const,
		today,
		...period,
		me: { id: me.id, name: me.name, monthlyTarget: me.monthlyTarget },
		month: {
			name: monthName(taxMonthOf(today)),
			sales: monthSales,
			count: monthRow?.count ?? 0,
			bonus: bonusFor(myTiers, monthSales).amount,
			next: nextTier(myTiers, monthSales)
		},
		row: statement.people[0] ?? null,
		entries,
		payments: payments.filter((p) => p.status !== 'void'),
		codes: codes.filter((c) => c.salesPersonId === me.id && c.isActive)
	};
};
