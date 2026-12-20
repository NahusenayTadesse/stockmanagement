import { error } from '@sveltejs/kit';
import { hasPermission } from '@nahu/admin-kit/server/permissions';
import { localToday } from '@nahu/admin-kit/time';
import { db } from '$lib/server/db';
import { orgIdOf } from '$lib/server/tenant';
import { categoryOptions, methodOptions, saleItemOptions } from '$lib/server/options';
import { datePresets } from '$lib/server/transactions';
import {
	commissionPayments,
	commissionRules,
	commissionStatement,
	commissionTiers,
	periodOf,
	personEntries,
	promoCodes,
	salesPeople,
	salesPersonOptions,
	salesPersonRow,
	settingsOf,
	staffNotSelling
} from '$lib/server/commissions';
import { commissionActions, commissionForms } from '$lib/server/commissions/actions';
import type { PageServerLoad } from './$types';

/** One sales person: how they are doing, what they are owed, their codes and rates, and paying them. */
export const load: PageServerLoad = async ({ locals, params, url }) => {
	const orgId = orgIdOf(locals);
	const id = Number(params.id);
	const person = Number.isInteger(id) ? await salesPersonRow(orgId, id) : null;
	if (!person) error(404, 'Not found');
	const today = localToday();
	const period = periodOf(url.searchParams, today);
	const [
		statement,
		entries,
		payments,
		codes,
		rules,
		tiers,
		people,
		summary,
		staff,
		settings,
		methods,
		items,
		categories,
		forms
	] = await Promise.all([
		commissionStatement(orgId, { ...period, today, salesPersonId: id }),
		personEntries(orgId, id, period),
		commissionPayments(orgId, id),
		promoCodes(orgId),
		commissionRules(orgId),
		commissionTiers(orgId),
		salesPersonOptions(orgId),
		salesPeople(orgId, today),
		staffNotSelling(orgId),
		settingsOf(orgId, db),
		methodOptions(orgId),
		saleItemOptions(orgId),
		categoryOptions(orgId),
		commissionForms(today)
	]);
	const me = summary.find((p) => p.id === id)!;
	return {
		today,
		...period,
		presets: datePresets(today).filter((p) => p.key !== 'today'),
		person: { ...person, monthSales: me?.monthSales ?? 0, monthCount: me?.monthCount ?? 0 },
		row: statement.people.find((p) => p.id === id) ?? null,
		bonuses: statement.bonuses,
		entries,
		payments,
		codes: codes.filter((c) => c.salesPersonId === id),
		takenCodes: codes.map((c) => c.code),
		/** Their own rates, and the business's for everyone, which apply where they have none. */
		ownRules: rules.filter((r) => r.salesPersonId === id),
		generalRules: rules.filter((r) => r.salesPersonId === null && r.isActive),
		ownTiers: tiers.filter((t) => t.salesPersonId === id),
		generalTiers: tiers.filter((t) => t.salesPersonId === null && t.isActive),
		people,
		staff,
		settings,
		methods,
		items,
		categories,
		forms,
		canPay: hasPermission(locals, 'commissions.pay'),
		canManage: hasPermission(locals, 'commissions.manage')
	};
};

export const actions = commissionActions;
