/**
 * The warranty certificate's wording, shared by Settings (the editor and its preview) and the
 * printed certificate: the colours it can take, the placeholders a template may use, and the
 * built-in wording printed until a business writes its own.
 */
import { m } from '$lib/paraglide/messages.js';
import { WARRANTY_ACCENTS } from '$lib/constants';

export { WARRANTY_ACCENTS };
/** The frame and heading colours a template can pick; the hex is the ink on paper. */
export type WarrantyAccent = (typeof WARRANTY_ACCENTS)[number];

export const ACCENT_INK: Record<WarrantyAccent, string> = {
	navy: '#071046',
	green: '#2f6b1f',
	maroon: '#7a1f2b',
	teal: '#0f5e63',
	gold: '#8a6512',
	charcoal: '#262626'
};

export function accentChoices() {
	const names: Record<WarrantyAccent, () => string> = {
		navy: m.sales_warranty_accent_navy,
		green: m.sales_warranty_accent_green,
		maroon: m.sales_warranty_accent_maroon,
		teal: m.sales_warranty_accent_teal,
		gold: m.sales_warranty_accent_gold,
		charcoal: m.sales_warranty_accent_charcoal
	};
	return WARRANTY_ACCENTS.map((value) => ({ value, name: names[value]() }));
}

/** What a template may write in braces, and what each stands for. */
export const WARRANTY_PLACEHOLDERS = ['customer', 'business', 'invoice', 'date', 'branch'] as const;
export type WarrantyPlaceholder = (typeof WARRANTY_PLACEHOLDERS)[number];

export function placeholderHints(): Record<WarrantyPlaceholder, string> {
	return {
		customer: m.sales_warranty_ph_customer(),
		business: m.sales_warranty_ph_business(),
		invoice: m.sales_warranty_ph_invoice(),
		date: m.sales_warranty_ph_date(),
		branch: m.sales_warranty_ph_branch()
	};
}

const escape = (text: string) =>
	text.replace(
		/[&<>"']/g,
		(c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!
	);

/**
 * The template's HTML with `{customer}` and the rest filled in. The values are escaped: a customer
 * called `<b>` prints as written. Braces that name nothing are left as typed.
 */
export function fillPlaceholders(html: string, values: Record<WarrantyPlaceholder, string>) {
	return html.replace(/\{(\w+)\}/g, (whole, key: string) =>
		key in values ? escape(values[key as WarrantyPlaceholder]) : whole
	);
}

type Wording = { title: string; body: string };

/**
 * The wording a business starts from, in the language it works in. Written as a shop selling
 * phones, electronics or appliances would word it; every line can be changed in Settings.
 */
const BUILT_IN: { en: Wording; am: Wording } = {
	en: {
		title: 'Warranty Certificate',
		body: [
			'<p>{business} warrants that the products listed on this certificate, sold to {customer} under invoice {invoice} on {date}, are free from defects in materials and workmanship for the warranty period shown against each product.</p>',
			'<h3>Terms and conditions</h3>',
			'<ol>',
			'<li>This warranty is valid only when this certificate and the original invoice are presented.</li>',
			'<li>During the warranty period we will repair a faulty product free of charge or, at our option, replace it.</li>',
			'<li>The warranty does not cover physical damage, liquid or fire damage, misuse, incorrect installation, power surges, or normal wear and tear.</li>',
			'<li>The warranty is void if the product has been opened, repaired or modified by anyone other than us or our authorised service centre, or if its serial number or seal has been removed or altered.</li>',
			'<li>Accessories, batteries and consumables are covered only where stated on this certificate.</li>',
			'<li>A repaired or replaced product is covered for the rest of the original warranty period.</li>',
			'<li>We are not responsible for lost data. Please back up your data before handing in a product.</li>',
			'</ol>',
			'<h3>How to make a claim</h3>',
			'<p>Bring the product with this certificate and the invoice to {branch} or any of our shops. For help, contact us using the details at the top of this certificate.</p>'
		].join('')
	},
	am: {
		title: 'የዋስትና ሰርተፊኬት',
		body: [
			'<p>{business} በዚህ ሰርተፊኬት ላይ የተዘረዘሩት ዕቃዎች፣ በ{date} በደረሰኝ ቁጥር {invoice} ለ{customer} የተሸጡት፣ ከእያንዳንዱ ዕቃ ፊት ለፊት ለተጠቀሰው የዋስትና ጊዜ ከጥሬ ዕቃም ሆነ ከአሠራር ጉድለት ነጻ መሆናቸውን ዋስትና ይሰጣል።</p>',
			'<h3>ውሎችና ሁኔታዎች</h3>',
			'<ol>',
			'<li>ይህ ዋስትና የሚጸናው ይህ ሰርተፊኬትና ዋናው ደረሰኝ ሲቀርቡ ብቻ ነው።</li>',
			'<li>በዋስትናው ጊዜ ውስጥ የተበላሸ ዕቃ ያለ ክፍያ እንጠግናለን፤ ወይም እንደ ምርጫችን እንቀይራለን።</li>',
			'<li>ዋስትናው አካላዊ ጉዳትን፣ የፈሳሽ ወይም የእሳት ጉዳትን፣ የአጠቃቀም ስህተትን፣ የተሳሳተ ተከላን፣ የኤሌክትሪክ መዋዠቅንና መደበኛ እርጅናን አይሸፍንም።</li>',
			'<li>ዕቃው ከእኛ ወይም ከተፈቀደለት የጥገና ማዕከላችን ውጪ በሌላ ሰው ከተከፈተ፣ ከተጠገነ ወይም ከተለወጠ፣ ወይም የሴሪያል ቁጥሩ ወይም ማኅተሙ ከተነሳ ወይም ከተቀየረ ዋስትናው ይሰረዛል።</li>',
			'<li>መለዋወጫዎች፣ ባትሪዎችና አላቂ ዕቃዎች የሚሸፈኑት በዚህ ሰርተፊኬት ላይ ከተጠቀሱ ብቻ ነው።</li>',
			'<li>የተጠገነ ወይም የተቀየረ ዕቃ ለቀረው የመጀመሪያው የዋስትና ጊዜ ይሸፈናል።</li>',
			'<li>ለጠፋ መረጃ ኃላፊነት አንወስድም። ዕቃውን ከማስረከብዎ በፊት መረጃዎን ይቅዱ (backup ያድርጉ)።</li>',
			'</ol>',
			'<h3>የዋስትና ጥያቄ እንዴት እንደሚያቀርቡ</h3>',
			'<p>ዕቃውን ከዚህ ሰርተፊኬትና ከደረሰኙ ጋር ይዘው ወደ {branch} ወይም ወደ ማንኛውም ሱቃችን ይምጡ። ለእርዳታ በዚህ ሰርተፊኬት አናት ላይ ባለው አድራሻ ያግኙን።</p>'
		].join('')
	}
};

export function builtInWarranty(locale: string): Wording & { accent: WarrantyAccent } {
	return { ...(locale === 'am' ? BUILT_IN.am : BUILT_IN.en), accent: 'navy' };
}

/** One product on a certificate: what it is, which units, and from when to when it is covered. */
export type CoveredProduct = {
	id: number;
	name: string;
	sku: string | null;
	serials: string[];
	quantity: number;
	unit: string | null;
	months: number;
	from: string;
	until: string;
};
