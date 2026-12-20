/**
 * The form actions behind the commission dialogs. The same dialogs open from several screens — a
 * person's page pays them and gives them a code, an item's page sets its rate — so every screen
 * that shows one spreads these into its own actions, and loads `commissionForms` for its data.
 */
import type { RequestEvent } from '@sveltejs/kit';
import { superValidate } from 'sveltekit-superforms';
import { zod4 } from 'sveltekit-superforms/adapters';
import { requirePermission } from '@nahu/admin-kit/server/permissions';
import { localToday } from '@nahu/admin-kit/time';
import { formatETB } from '@nahu/admin-kit/global';
import { db } from '$lib/server/db';
import { orgIdOf } from '$lib/server/tenant';
import { attempt, attemptForm, invalidForm, refusal } from '$lib/server/actions';
import {
	commissionAdjust,
	commissionPay,
	promoCodeSave,
	removeById,
	ruleSave,
	salesPersonSave,
	settingsSave,
	tierSave
} from '$lib/schemas/commissions';
import { adjustCommission, payCommission, saveSettings, settingsOf } from './index';
import { removeRow, saveCode, savePerson, saveRule, saveTier } from './manage';
import { m } from '$lib/paraglide/messages.js';

/** Empty forms for every dialog, ready for `FormDialog`. */
export async function commissionForms(today = localToday()) {
	const [person, code, rule, tier, pay, adjust] = await Promise.all([
		superValidate(zod4(salesPersonSave), { errors: false }),
		superValidate(zod4(promoCodeSave), { errors: false }),
		superValidate(zod4(ruleSave), { errors: false }),
		superValidate(zod4(tierSave), { errors: false }),
		superValidate({ upTo: today, occurredOn: today }, zod4(commissionPay), { errors: false }),
		superValidate({ earnedOn: today }, zod4(commissionAdjust), { errors: false })
	]);
	return { person, code, rule, tier, pay, adjust };
}

/** A row taken away by its id, posted plainly. */
async function removeAction(event: RequestEvent, what: 'rule' | 'tier' | 'code') {
	requirePermission(event.locals, 'commissions.manage');
	const orgId = orgIdOf(event.locals);
	const parsed = removeById.safeParse({ id: (await event.request.formData()).get('id') });
	if (!parsed.success) return refusal(m.commission_v_rule_gone(), 400);
	return attempt(event, async () => {
		const done = await db.transaction((tx) => removeRow(tx, event, orgId, what, parsed.data.id));
		return what === 'code' && done === 'off'
			? m.commission_code_switched_off()
			: m.commission_removed();
	});
}

export const commissionActions = {
	savePerson: async (event: RequestEvent) => {
		requirePermission(event.locals, 'commissions.manage');
		const orgId = orgIdOf(event.locals);
		const form = await superValidate(event.request, zod4(salesPersonSave));
		if (!form.valid) return invalidForm(form);
		return attemptForm(form, async () => {
			const saved = await db.transaction(async (tx) =>
				savePerson(tx, event, orgId, form.data, await settingsOf(orgId, tx), localToday())
			);
			return form.data.id
				? m.commission_person_saved({ name: saved.name })
				: m.commission_person_added({ name: saved.name });
		});
	},

	saveCode: async (event: RequestEvent) => {
		requirePermission(event.locals, 'commissions.manage');
		const orgId = orgIdOf(event.locals);
		const form = await superValidate(event.request, zod4(promoCodeSave));
		if (!form.valid) return invalidForm(form);
		return attemptForm(form, async () => {
			const saved = await db.transaction((tx) => saveCode(tx, event, orgId, form.data));
			return m.commission_code_saved({ code: saved.code });
		});
	},
	removeCode: (event: RequestEvent) => removeAction(event, 'code'),

	saveCommissionRule: async (event: RequestEvent) => {
		requirePermission(event.locals, 'commissions.manage');
		const orgId = orgIdOf(event.locals);
		const form = await superValidate(event.request, zod4(ruleSave));
		if (!form.valid) return invalidForm(form);
		return attemptForm(form, async () => {
			await db.transaction((tx) => saveRule(tx, event, orgId, form.data));
			return m.commission_rule_saved();
		});
	},
	removeCommissionRule: (event: RequestEvent) => removeAction(event, 'rule'),

	saveTier: async (event: RequestEvent) => {
		requirePermission(event.locals, 'commissions.manage');
		const orgId = orgIdOf(event.locals);
		const form = await superValidate(event.request, zod4(tierSave));
		if (!form.valid) return invalidForm(form);
		return attemptForm(form, async () => {
			await db.transaction((tx) => saveTier(tx, event, orgId, form.data));
			return m.commission_tier_saved();
		});
	},
	removeTier: (event: RequestEvent) => removeAction(event, 'tier'),

	pay: async (event: RequestEvent) => {
		requirePermission(event.locals, 'commissions.pay');
		const orgId = orgIdOf(event.locals);
		const form = await superValidate(event.request, zod4(commissionPay));
		if (!form.valid) return invalidForm(form);
		return attemptForm(form, async () => {
			const paid = await db.transaction((tx) =>
				payCommission(tx, event, orgId, { ...form.data, today: localToday() })
			);
			return paid.withheld
				? m.commission_paid_withheld({
						name: paid.name,
						amount: formatETB(paid.amount - paid.withheld),
						withheld: formatETB(paid.withheld)
					})
				: m.commission_paid({ name: paid.name, amount: formatETB(paid.amount) });
		});
	},

	adjust: async (event: RequestEvent) => {
		requirePermission(event.locals, 'commissions.pay');
		const orgId = orgIdOf(event.locals);
		const form = await superValidate(event.request, zod4(commissionAdjust));
		if (!form.valid) return invalidForm(form);
		return attemptForm(form, async () => {
			const done = await db.transaction((tx) => adjustCommission(tx, event, orgId, form.data));
			return m.commission_adjusted({ name: done.name });
		});
	},

	saveSettings: async (event: RequestEvent) => {
		requirePermission(event.locals, 'commissions.manage');
		const orgId = orgIdOf(event.locals);
		const form = await superValidate(event.request, zod4(settingsSave));
		if (!form.valid) return invalidForm(form);
		return attemptForm(form, async () => {
			await db.transaction((tx) => saveSettings(tx, event, orgId, form.data));
			return m.commission_settings_saved();
		});
	}
};
