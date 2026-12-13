import { superValidate } from 'sveltekit-superforms';
import { zod4 } from 'sveltekit-superforms/adapters';
import { hasPermission, requirePermission } from '@nahu/admin-kit/server/permissions';
import { localToday } from '@nahu/admin-kit/time';
import { formatETB } from '@nahu/admin-kit/global';
import { db } from '$lib/server/db';
import { orgIdOf } from '$lib/server/tenant';
import { methodOptions } from '$lib/server/options';
import {
	monthName,
	payMonthTax,
	payWithholding,
	taxPayments,
	vatByMonth,
	withholdingOwed
} from '$lib/server/taxOwed';
import { attemptForm, invalidForm } from '$lib/server/actions';
import { idList, monthTaxPay, withholdingPay } from '$lib/schemas/owed';
import { cents } from '$lib/money';
import { m } from '$lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

/** What the tax office is owed — withholding, VAT and TOT — and the payments made to it. */
export const load: PageServerLoad = async ({ locals }) => {
	const orgId = orgIdOf(locals);
	const today = localToday();
	const [withholding, months, payments, methods, withholdingForm, monthForm] = await Promise.all([
		withholdingOwed(orgId),
		vatByMonth(orgId, today),
		taxPayments(orgId),
		methodOptions(orgId),
		superValidate({ occurredOn: today }, zod4(withholdingPay), { errors: false }),
		superValidate({ occurredOn: today, taxKind: 'vat' }, zod4(monthTaxPay), { errors: false })
	]);
	const due = months.filter((mo) => !mo.current);
	return {
		today,
		withholding,
		months,
		payments: payments.map((p) => ({ ...p, monthName: p.taxMonth ? monthName(p.taxMonth) : '' })),
		methods,
		withholdingForm,
		monthForm,
		totals: {
			withholding: cents(withholding.reduce((s, r) => s + r.withheld, 0)),
			vat: cents(due.reduce((s, mo) => s + mo.vatLeft, 0)),
			tot: cents(due.reduce((s, mo) => s + mo.totLeft, 0))
		},
		canPay: hasPermission(locals, 'transactions.manage')
	};
};

export const actions: Actions = {
	/** The ticked withholding paid on to the tax office as one payment. */
	withholding: async (event) => {
		requirePermission(event.locals, 'transactions.manage');
		const orgId = orgIdOf(event.locals);
		const form = await superValidate(event.request, zod4(withholdingPay));
		if (!form.valid) return invalidForm(form);
		return attemptForm(form, async () => {
			const paid = await db.transaction((tx) =>
				payWithholding(tx, event, orgId, { ...form.data, ids: idList(form.data.ids) })
			);
			return m.tax_withholding_paid({ amount: formatETB(paid.amount) });
		});
	},

	/** VAT or TOT for one month. */
	month: async (event) => {
		requirePermission(event.locals, 'transactions.manage');
		const orgId = orgIdOf(event.locals);
		const form = await superValidate(event.request, zod4(monthTaxPay));
		if (!form.valid) return invalidForm(form);
		return attemptForm(form, async () => {
			await db.transaction((tx) => payMonthTax(tx, event, orgId, form.data));
			return m.tax_month_paid({
				amount: formatETB(form.data.amount),
				kind: form.data.taxKind === 'vat' ? m.tax_kind_vat() : m.tax_kind_tot(),
				month: monthName(form.data.taxMonth)
			});
		});
	}
};
