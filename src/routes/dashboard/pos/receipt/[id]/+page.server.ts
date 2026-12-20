import { db } from '$lib/server/db';
import { orgIdOf } from '$lib/server/tenant';
import { hasFeature } from '$lib/server/features';
import { saleForPrint } from '$lib/server/salesDocs';
import { saleCreditOf, settingsOf } from '$lib/server/commissions';
import type { PageServerLoad } from './$types';

/** The till receipt, 80 mm wide. `tendered` and `change` come from the till that just sold it. */
export const load: PageServerLoad = async ({ params, locals, url }) => {
	const orgId = orgIdOf(locals);
	const sale = await saleForPrint(orgId, Number(params.id));
	const num = (k: string) => {
		const v = Number(url.searchParams.get(k));
		return Number.isFinite(v) && v > 0 ? v : null;
	};
	return { ...sale, tendered: num('tendered'), change: num('change'), soldBy: await soldBy() };

	/** Who sold it and the code used, when the business prints them. */
	async function soldBy() {
		if (!hasFeature(locals, 'commissions') || !(await settingsOf(orgId, db)).onReceipt) return null;
		const saleId = sale.doc.type === 'sales_return' ? sale.doc.returnOfId : sale.doc.id;
		const credit = saleId ? await saleCreditOf(orgId, saleId) : null;
		if (!credit) return null;
		const names = credit.shares.length ? credit.shares.map((s) => s.name) : [credit.person];
		const people = names.filter(Boolean).join(', ');
		return people || credit.code ? { people, code: credit.code } : null;
	}
};
