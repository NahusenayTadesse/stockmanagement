import { hasPermission } from '@nahu/admin-kit/server/permissions';
import { localToday } from '@nahu/admin-kit/time';
import { db } from '$lib/server/db';
import { orgIdOf } from '$lib/server/tenant';
import { bulkActions } from '$lib/server/bulk';
import { salesPerson } from '$lib/server/db/schema';
import { promoCodes, salesPeople, settingsOf, staffNotSelling } from '$lib/server/commissions';
import { commissionActions, commissionForms } from '$lib/server/commissions/actions';
import type { PageServerLoad } from './$types';

/** Everyone who sells for the business: staff and outsiders, their codes and how they are doing. */
export const load: PageServerLoad = async ({ locals }) => {
	const orgId = orgIdOf(locals);
	const today = localToday();
	const [people, staff, settings, codes, forms] = await Promise.all([
		salesPeople(orgId, today),
		staffNotSelling(orgId),
		settingsOf(orgId, db),
		promoCodes(orgId),
		commissionForms(today)
	]);
	return {
		people,
		staff,
		settings,
		takenCodes: codes.map((c) => c.code),
		forms,
		canManage: hasPermission(locals, 'commissions.manage')
	};
};

/** Ticked people switched on or off together; never deleted, their sales stay theirs. */
const bulk = bulkActions({
	table: salesPerson,
	permission: 'commissions.manage',
	audit: 'sales_person'
});

export const actions = {
	...commissionActions,
	bulkActivate: (event) => bulk.bulkActivate(event, orgIdOf(event.locals)),
	bulkDeactivate: (event) => bulk.bulkDeactivate(event, orgIdOf(event.locals))
} satisfies import('./$types').Actions;
