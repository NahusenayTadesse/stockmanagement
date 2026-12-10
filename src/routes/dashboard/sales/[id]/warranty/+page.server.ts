import { error } from '@sveltejs/kit';
import QRCode from 'qrcode';
import { effectivePermissions } from '@nahu/admin-kit/access';
import { access } from '$lib/access';
import { orgIdOf } from '$lib/server/tenant';
import { hasFeature } from '$lib/server/features';
import { saleForPrint } from '$lib/server/salesDocs';
import { chooseWording, coveredProducts, listTemplates } from '$lib/server/warranty';
import { fillPlaceholders } from '$lib/warranty';
import { ethiopianDay } from '$lib/format';
import { m } from '$lib/paraglide/messages.js';
import { getLocale } from '$lib/paraglide/runtime';
import type { PageServerLoad } from './$types';

/** The warranty certificate of a posted sale: every product sold on it that carries a warranty. */
export const load: PageServerLoad = async ({ params, locals, url }) => {
	if (!hasFeature(locals, 'warranty')) error(404, m.sales_warranty_feature_off());
	const orgId = orgIdOf(locals);
	const sale = await saleForPrint(orgId, Number(params.id));
	if (sale.doc.type !== 'issue' || sale.doc.status !== 'posted') {
		error(409, m.sales_warranty_posted_only());
	}
	const products = coveredProducts(sale.lines, sale.doc.docDate);
	if (!products.length) error(404, m.sales_warranty_nothing_covered());

	const templates = await listTemplates(orgId);
	const wording = chooseWording(
		templates,
		Number(url.searchParams.get('template')) || null,
		getLocale()
	);
	const invoice = sale.doc.number ?? String(sale.doc.id);
	const number = `W-${invoice}`;
	const customer = sale.buyer ? { name: sale.buyer.name, phone: sale.buyer.phone } : null;

	// What the paper says, readable by any phone camera: the shop can check a certificate brought
	// back to it against the sale, and a forged one does not match.
	const qrText = [
		`${sale.org.name} — ${wording.title} ${number}`,
		`${m.sales_warranty_invoice()}: ${invoice} (${sale.doc.docDate})`,
		customer && `${m.sales_warranty_issued_to()}: ${customer.name}`,
		...products
			.slice(0, 8)
			.map(
				(p) =>
					`${p.name}${p.serials.length ? ` [${p.serials.slice(0, 5).join(', ')}]` : ''} → ${p.until}`
			)
	]
		.filter(Boolean)
		.join('\n');

	return {
		templates: templates.map((t) => ({ value: t.id, name: t.name })),
		templateId: wording.id,
		// This page sits outside the dashboard layout, so it is told here rather than by the kit.
		canEditTemplates: access.canVisit(
			'/dashboard/admin-panel/warranty',
			effectivePermissions(access, locals.permList, locals.isSuperAdmin),
			locals.features
		),
		certificate: {
			business: {
				name: sale.org.name,
				logo: sale.org.logo,
				address: sale.branch.address ?? sale.org.address,
				phone: sale.branch.phone ?? sale.org.phone,
				tin: sale.org.tin
			},
			title: wording.title,
			accent: wording.accent,
			body: fillPlaceholders(wording.body, {
				customer: customer?.name ?? m.sales_cash_customer(),
				business: sale.org.name,
				invoice,
				date: ethiopianDay(sale.doc.docDate),
				branch: sale.branch.name ?? sale.org.name
			}),
			number,
			invoice,
			soldOn: sale.doc.docDate,
			branch: sale.branch.name,
			customer,
			products,
			seller: sale.seller,
			qr: await QRCode.toDataURL(qrText, { margin: 1, width: 220, errorCorrectionLevel: 'M' })
		}
	};
};
