<script lang="ts">
	import { fileUrl } from '@nahu/admin-kit/files';
	import { m } from '$lib/paraglide/messages.js';
	import { ethiopianDay } from '$lib/format';
	import { ACCENT_INK, type CoveredProduct, type WarrantyAccent } from '$lib/warranty';

	/**
	 * A warranty certificate on one A4 sheet: the business's letterhead and logo, the customer, the
	 * products covered with their serial numbers and dates, the template's terms, and room for a
	 * signature and stamp. Always dark ink on white, whatever the app's theme: it is paper.
	 *
	 * Printed from a sale, and drawn with sample data as the preview in Settings.
	 */
	let {
		business,
		title,
		body,
		accent,
		number,
		invoice,
		soldOn,
		branch,
		customer,
		products,
		seller = null,
		qr = null
	}: {
		business: {
			name: string;
			logo: string | null;
			address: string | null;
			phone: string | null;
			tin: string | null;
		};
		/** The heading: "Warranty Certificate". */
		title: string;
		/** The terms as safe HTML, placeholders already filled. */
		body: string;
		accent: WarrantyAccent;
		/** The certificate's own number. */
		number: string;
		/** The sale's number. */
		invoice: string;
		/** `YYYY-MM-DD`: the day of the sale, when the cover starts. */
		soldOn: string;
		branch: string | null;
		/** Nobody named: a walk-in buyer. */
		customer: { name: string; phone: string | null } | null;
		products: CoveredProduct[];
		seller?: string | null;
		/** A QR code (data URL) repeating what the certificate says, for checking it later. */
		qr?: string | null;
	} = $props();

	const contact = $derived(
		[
			business.address,
			business.phone && m.sales_warranty_tel({ phone: business.phone }),
			business.tin && m.sales_warranty_tin({ tin: business.tin })
		]
			.filter(Boolean)
			.join('  ·  ')
	);
</script>

<article class="certificate" style:--accent={ACCENT_INK[accent]}>
	<div class="frame">
		<div class="inner">
			<span class="corner tl" aria-hidden="true"></span>
			<span class="corner tr" aria-hidden="true"></span>
			<span class="corner bl" aria-hidden="true"></span>
			<span class="corner br" aria-hidden="true"></span>

			<header class="head">
				<div class="brand">
					{#if business.logo}
						<img
							src={fileUrl(business.logo)}
							alt={m.sales_logo_alt({ name: business.name })}
							class="logo"
						/>
					{/if}
					<div>
						<p class="business">{business.name}</p>
						{#if contact}<p class="contact">{contact}</p>{/if}
					</div>
				</div>
				<dl class="ref">
					<div>
						<dt>{m.sales_warranty_cert_no()}</dt>
						<dd>{number}</dd>
					</div>
					<div>
						<dt>{m.sales_warranty_issued_on()}</dt>
						<dd>{ethiopianDay(soldOn)}</dd>
					</div>
				</dl>
			</header>

			<div class="heading">
				<span class="rule" aria-hidden="true"></span>
				<h1>{title}</h1>
				<span class="rule" aria-hidden="true"></span>
			</div>
			<p class="lede">{m.sales_warranty_lede()}</p>

			<section class="parties">
				<div>
					<h2>{m.sales_warranty_issued_to()}</h2>
					<p class="strong">{customer?.name ?? m.sales_cash_customer()}</p>
					{#if customer?.phone}<p>{customer.phone}</p>{/if}
				</div>
				<div>
					<h2>{m.sales_warranty_invoice()}</h2>
					<p class="strong">{invoice}</p>
					<p>{ethiopianDay(soldOn)} <span class="muted">({soldOn})</span></p>
				</div>
				<div>
					<h2>{m.sales_warranty_sold_at()}</h2>
					<p class="strong">{branch ?? business.name}</p>
					{#if seller}<p>{m.sales_warranty_sold_by({ name: seller })}</p>{/if}
				</div>
			</section>

			<table class="products">
				<thead>
					<tr>
						<th class="n">#</th>
						<th>{m.sales_warranty_col_product()}</th>
						<th>{m.sales_warranty_col_serial()}</th>
						<th class="num">{m.sales_warranty_col_qty()}</th>
						<th>{m.sales_warranty_col_period()}</th>
						<th>{m.sales_warranty_col_until()}</th>
					</tr>
				</thead>
				<tbody>
					{#each products as product, index (product.id)}
						<tr>
							<td class="n">{index + 1}</td>
							<td>
								<span class="strong">{product.name}</span>
								{#if product.sku}<span class="muted block">{product.sku}</span>{/if}
							</td>
							<td class="serials">{product.serials.length ? product.serials.join(', ') : '—'}</td>
							<td class="num">{product.quantity}{product.unit ? ` ${product.unit}` : ''}</td>
							<td>{m.stock_warranty_months({ months: product.months })}</td>
							<td>
								<span class="strong">{ethiopianDay(product.until)}</span>
								<span class="muted block">{product.until}</span>
							</td>
						</tr>
					{/each}
				</tbody>
			</table>

			<section class="terms">
				<!-- eslint-disable-next-line svelte/no-at-html-tags -- the template is cleaned to the rich-text allowlist when saved, and the values filled into it are escaped -->
				{@html body}
			</section>

			<footer class="foot">
				<div class="sign">
					<div class="stamp" aria-hidden="true">{m.sales_warranty_stamp()}</div>
					<p class="line">{m.sales_warranty_authorised()}</p>
				</div>
				<div class="sign">
					<p class="line">{m.sales_warranty_customer_sign()}</p>
				</div>
				{#if qr}
					<figure class="qr">
						<img src={qr} alt={m.sales_warranty_qr_alt()} />
						<figcaption>{m.sales_warranty_qr_caption()}</figcaption>
					</figure>
				{/if}
			</footer>
			<p class="keep">{m.sales_warranty_keep()}</p>
		</div>
	</div>
</article>

<style>
	.certificate {
		--ink: #1c1c1c;
		--muted: #5f5f5f;
		--tint: color-mix(in srgb, var(--accent) 8%, white);
		box-sizing: border-box;
		width: 210mm;
		min-height: 296mm;
		padding: 9mm;
		background: #fff;
		color: var(--ink);
		font-size: 9.5pt;
		line-height: 1.45;
		print-color-adjust: exact;
		-webkit-print-color-adjust: exact;
	}
	.frame {
		border: 2.5px solid var(--accent);
		padding: 3px;
		min-height: calc(296mm - 18mm);
		box-sizing: border-box;
		display: flex;
	}
	.inner {
		position: relative;
		flex: 1;
		border: 0.8px solid var(--accent);
		padding: 9mm 11mm 7mm;
		display: flex;
		flex-direction: column;
		gap: 5mm;
	}
	.corner {
		position: absolute;
		width: 9px;
		height: 9px;
		background: var(--accent);
		transform: rotate(45deg);
	}
	.tl {
		top: -5px;
		left: -5px;
	}
	.tr {
		top: -5px;
		right: -5px;
	}
	.bl {
		bottom: -5px;
		left: -5px;
	}
	.br {
		bottom: -5px;
		right: -5px;
	}

	.head {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 8mm;
		padding-bottom: 4mm;
		border-bottom: 0.8px solid color-mix(in srgb, var(--accent) 35%, white);
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 4mm;
	}
	.logo {
		height: 18mm;
		max-width: 40mm;
		object-fit: contain;
	}
	.business {
		font-family: Georgia, 'Noto Serif Ethiopic', 'Nyala', serif;
		font-size: 17pt;
		font-weight: 700;
		line-height: 1.15;
		color: var(--accent);
	}
	.contact {
		margin-top: 1mm;
		color: var(--muted);
		font-size: 8.5pt;
	}
	.ref {
		display: grid;
		gap: 1.5mm;
		text-align: right;
		white-space: nowrap;
	}
	.ref dt {
		font-size: 7pt;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--muted);
	}
	.ref dd {
		font-weight: 600;
	}

	.heading {
		display: flex;
		align-items: center;
		gap: 5mm;
		margin-top: 2mm;
	}
	.rule {
		flex: 1;
		height: 4px;
		border-top: 0.8px solid var(--accent);
		border-bottom: 0.8px solid var(--accent);
	}
	h1 {
		font-family: Georgia, 'Noto Serif Ethiopic', 'Nyala', serif;
		font-size: 21pt;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		text-align: center;
		color: var(--accent);
		line-height: 1.2;
	}
	.lede {
		text-align: center;
		font-style: italic;
		color: var(--muted);
		margin-top: -2mm;
	}

	.parties {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		border: 0.8px solid color-mix(in srgb, var(--accent) 35%, white);
		background: var(--tint);
	}
	.parties > div {
		padding: 2.5mm 4mm;
	}
	.parties > div + div {
		border-left: 0.8px solid color-mix(in srgb, var(--accent) 35%, white);
	}
	h2 {
		font-size: 7pt;
		font-weight: 600;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--accent);
		margin-bottom: 0.5mm;
	}

	.products {
		width: 100%;
		border-collapse: collapse;
	}
	.products th {
		background: var(--accent);
		color: #fff;
		font-size: 7.5pt;
		font-weight: 600;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		text-align: left;
		padding: 2mm 2.5mm;
	}
	.products td {
		padding: 2mm 2.5mm;
		vertical-align: top;
		border-bottom: 0.6px solid #d6d6d6;
	}
	.products tbody tr:nth-child(even) td {
		background: var(--tint);
	}
	.products .n {
		width: 6mm;
		color: var(--muted);
	}
	.products .num {
		text-align: right;
		white-space: nowrap;
	}
	.serials {
		font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
		font-size: 8.5pt;
		word-break: break-all;
	}

	.terms {
		font-size: 8.5pt;
		text-align: justify;
	}
	.terms :global(p) {
		margin: 0 0 2mm;
	}
	.terms :global(h2),
	.terms :global(h3),
	.terms :global(h4) {
		font-size: 8pt;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--accent);
		margin: 3mm 0 1.5mm;
	}
	.terms :global(ol),
	.terms :global(ul) {
		margin: 0 0 2mm;
		padding-left: 5mm;
	}
	.terms :global(ol) {
		list-style: decimal;
	}
	.terms :global(ul) {
		list-style: disc;
	}
	.terms :global(li) {
		margin-bottom: 1mm;
		padding-left: 1mm;
	}
	.terms :global(strong),
	.terms :global(b) {
		font-weight: 700;
	}
	.terms :global(em),
	.terms :global(i) {
		font-style: italic;
	}
	.terms :global(u) {
		text-decoration: underline;
	}
	.terms :global(blockquote) {
		border-left: 2px solid var(--accent);
		padding-left: 3mm;
		color: var(--muted);
	}
	.terms :global(hr) {
		border: 0;
		border-top: 0.6px solid #d6d6d6;
		margin: 2mm 0;
	}
	.terms :global(a) {
		color: var(--accent);
		text-decoration: underline;
	}

	.foot {
		margin-top: auto;
		display: flex;
		align-items: flex-end;
		gap: 10mm;
		padding-top: 4mm;
		break-inside: avoid;
	}
	.sign {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2mm;
	}
	.stamp {
		width: 24mm;
		height: 24mm;
		border: 1px dashed color-mix(in srgb, var(--accent) 45%, white);
		border-radius: 50%;
		display: grid;
		place-items: center;
		font-size: 7pt;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: color-mix(in srgb, var(--accent) 55%, white);
	}
	.line {
		width: 100%;
		border-top: 0.8px solid var(--ink);
		padding-top: 1mm;
		text-align: center;
		font-size: 8pt;
		color: var(--muted);
		margin-top: 12mm;
	}
	.stamp + .line {
		margin-top: 0;
	}
	.qr {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1mm;
	}
	.qr img {
		width: 22mm;
		height: 22mm;
	}
	.qr figcaption {
		font-size: 6.5pt;
		color: var(--muted);
		max-width: 26mm;
		text-align: center;
	}
	.keep {
		text-align: center;
		font-size: 7.5pt;
		color: var(--muted);
		border-top: 0.6px solid #d6d6d6;
		padding-top: 2mm;
	}

	.strong {
		font-weight: 600;
	}
	.muted {
		color: var(--muted);
		font-size: 8pt;
	}
	.block {
		display: block;
	}
</style>
