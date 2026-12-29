<script lang="ts">
	import { tick } from 'svelte';
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import Plus from '@lucide/svelte/icons/plus';
	import Printer from '@lucide/svelte/icons/printer';
	import BadgeCheck from '@lucide/svelte/icons/badge-check';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import X from '@lucide/svelte/icons/x';
	import { Badge } from '@nahu/admin-kit/components/ui/badge/index.js';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import * as Card from '@nahu/admin-kit/components/ui/card/index.js';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { Input } from '@nahu/admin-kit/components/ui/input/index.js';
	import { Label } from '@nahu/admin-kit/components/ui/label/index.js';
	import { Textarea } from '@nahu/admin-kit/components/ui/textarea/index.js';
	import ComboboxComp from '@nahu/admin-kit/formComponents/ComboboxComp.svelte';
	import ImagePicker from '@nahu/admin-kit/formComponents/ImagePicker.svelte';
	import LoadingBtn from '@nahu/admin-kit/formComponents/LoadingBtn.svelte';
	import { formatETB } from '@nahu/admin-kit/global';
	import NewCustomer from '$lib/components/quick/NewCustomer.svelte';
	import { lineAmounts, saleTotRate, saleVatRate, type TaxCode } from '$lib/taxRules';
	import ReceiptInput from '$lib/components/receipts/ReceiptInput.svelte';
	import MissingStock from '$lib/components/sales/MissingStock.svelte';
	import SellerField, {
		noSeller,
		sellerPayload,
		sellerProblem
	} from '$lib/components/sales/SellerField.svelte';
	import { promoPrice } from '$lib/commissions';
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime';

	let { data, form } = $props();

	type Line = {
		key: number;
		itemId: number | undefined;
		uomId: number | undefined;
		quantity: number;
		unitPrice: number;
		/** Typed in by the seller: kept when the customer (and so the price list) changes. */
		manual: boolean;
		/** The serial (IMEI) numbers sold, picked from those in stock here. */
		serials: string[];
	};

	const amharic = getLocale() === 'am';
	const byId = $derived(new Map(data.items.map((i) => [i.id, i])));
	const nameOf = (i: { name: string; nameAm: string | null }) =>
		amharic && i.nameAm ? i.nameAm : i.name;
	/** None here, as far as the system knows. */
	const outOfStock = (i: (typeof data.items)[number]) => i.onHand != null && i.onHand <= 0;
	/**
	 * Cards for the item picker: the photo, the code, and what it sells for and how many are here.
	 * What the system shows none of is greyed out and last, but can still be picked: the shelf may
	 * know better.
	 */
	const itemChoices = $derived(
		[...data.items]
			.sort((a, b) => Number(outOfStock(a)) - Number(outOfStock(b)))
			.map((i) => {
				const price = listPrice(i.id, i.baseUomId);
				return {
					value: i.id,
					name: nameOf(i),
					description: i.sku,
					image: i.image,
					muted: outOfStock(i),
					meta: [
						price != null && formatETB(price),
						outOfStock(i)
							? m.sales_out_of_stock()
							: i.onHand != null && m.sales_record_in_stock({ quantity: `${i.onHand} ${i.unit}` })
					]
						.filter(Boolean)
						.join(' · ')
				};
			})
	);

	let nextKey = 1;
	const blank = (): Line => ({
		key: nextKey++,
		itemId: undefined,
		uomId: undefined,
		quantity: 1,
		unitPrice: 0,
		manual: false,
		serials: []
	});

	let lines = $state<Line[]>([blank()]);
	/** By item: the seller has the goods though the system shows too few, and the date on them. */
	let found = $state<Record<number, { add: boolean; expiryDate: string }>>({});
	let customerId = $state<number | undefined>(undefined);
	let addedCustomers = $state<{ value: number; name: string; priceListId: null }[]>([]);
	let methodId = $state<number | undefined>(undefined);
	let paidText = $state('');
	let reference = $state('');
	/** The transfer's screenshot: filed under the payment when the sale is saved. */
	let receipt = $state<File | null>(null);
	let note = $state('');
	/** The note field, folded away until asked for: most sales have none. */
	let noting = $state(false);
	let requestKey = $state(crypto.randomUUID());
	let busy = $state(false);
	let newCustomer = $state<NewCustomer>();
	/** Who sold it and the promo code: when the business uses sales people. */
	let seller = $state(noSeller());
	let fromForm = $state<HTMLFormElement>();
	let pickedFrom = $state<number>();

	const customers = $derived([...(data.customers ?? []), ...addedCustomers]);
	const customer = $derived(customers.find((c) => c.value === customerId));
	const priceKey = $derived(customer?.priceListId ? String(customer.priceListId) : 'list');
	const methods = $derived(data.methods ?? []);
	const method = $derived(methods.find((x) => x.value === methodId) ?? methods[0]);

	function listPrice(itemId: number, uomId: number) {
		const key = `${itemId}:${uomId}`;
		return data.priceTables?.[priceKey]?.[key] ?? data.priceTables?.list?.[key] ?? null;
	}

	/** The price a line starts at: the list price, less the promo code's discount. */
	function startPrice(itemId: number, uomId: number) {
		const list = listPrice(itemId, uomId);
		return list === null ? 0 : promoPrice(list, seller.discountPercent);
	}

	// A customer with a price list, or a promo code with a discount, reprices every line the seller
	// did not price by hand.
	$effect(() => {
		void priceKey;
		void seller.discountPercent;
		for (const l of lines) {
			if (!l.manual && l.itemId && l.uomId) l.unitPrice = startPrice(l.itemId, l.uomId);
		}
	});

	function pickItem(l: Line, id: number) {
		const it = byId.get(id);
		l.itemId = id;
		l.uomId = it?.baseUomId;
		l.manual = false;
		l.serials = [];
		l.unitPrice = it ? startPrice(id, it.baseUomId) : 0;
		// The last line filled: a fresh one ready for the next item.
		if (lines[lines.length - 1] === l) lines.push(blank());
	}

	function pickUnit(l: Line, uomId: number) {
		l.uomId = uomId;
		if (!l.manual && l.itemId) l.unitPrice = startPrice(l.itemId, uomId);
	}

	const serialList = (l: Line) => l.serials;

	/**
	 * By item: what this sale needs beyond what the system shows here, so the seller can say they
	 * have it. Counted over every line of the item, in its base unit. Kits and services are left
	 * out: they have no shelf of their own.
	 */
	const shortages = $derived.by(() => {
		const out: [number, { short: number; needed: number; unknown: string[] }][] = [];
		for (const id of new Set(lines.map((l) => l.itemId))) {
			const it = id ? byId.get(id) : undefined;
			if (!it || it.kind !== 'stock' || it.onHand == null) continue;
			const mine = lines.filter((l) => l.itemId === id);
			if (it.trackSerials) {
				const here = new Set(data.serials?.[it.id] ?? []);
				const unknown = mine.flatMap((l) => l.serials).filter((n) => !here.has(n));
				if (unknown.length) out.push([it.id, { short: unknown.length, needed: 0, unknown }]);
				continue;
			}
			const needed = mine.reduce(
				(sum, l) => sum + l.quantity * (it.units.find((u) => u.uomId === l.uomId)?.factor ?? 1),
				0
			);
			const short = Math.round((needed - it.onHand) * 10000) / 10000;
			if (short > 0) out.push([it.id, { short, needed, unknown: [] }]);
		}
		return new Map(out);
	});
	/** The first line of each short item: the one that asks. */
	const asksOn = $derived(
		new Set(
			[...shortages.keys()].map((id) => lines.find((l) => l.itemId === id)?.key).filter(Boolean)
		)
	);
	/** Short and not yet said to be on the shelf, or found without the date an expiring item needs. */
	const unanswered = $derived(
		[...shortages.keys()].filter((id) => {
			const f = found[id];
			return !f?.add || (byId.get(id)?.trackExpiry && !f.expiryDate);
		})
	);

	/** The numbers of an item in stock here that no line has picked yet. */
	function serialChoices(l: Line) {
		const taken = new Set(lines.flatMap((x) => (x.itemId === l.itemId ? x.serials : [])));
		return (data.serials?.[l.itemId ?? 0] ?? [])
			.filter((n) => !taken.has(n))
			.map((n) => ({ value: n, name: n }));
	}

	// ── Totals, as posting will work them out ─────────────────────────────────────────────
	const rows = $derived(
		lines.map((l) => {
			const it = l.itemId ? byId.get(l.itemId) : undefined;
			if (!it || !data.tax) return { line: l, it, qty: 0, net: 0, vat: 0, tot: 0, gross: 0 };
			const qty = it.trackSerials ? serialList(l).length : l.quantity;
			return {
				line: l,
				it,
				qty,
				...lineAmounts(
					qty,
					l.unitPrice,
					saleVatRate(data.tax, it.taxCode as TaxCode),
					saleTotRate(data.tax, it.totRate)
				)
			};
		})
	);
	const filled = $derived(rows.filter((r) => r.it && r.qty > 0));
	const sellerIssue = $derived(data.seller ? sellerProblem(seller) : null);
	const sum = (k: 'net' | 'vat' | 'tot' | 'gross') =>
		Math.round(filled.reduce((s, r) => s + r[k], 0) * 100) / 100;
	const totals = $derived({
		net: sum('net'),
		vat: sum('vat'),
		tot: sum('tot'),
		gross: sum('gross')
	});

	/** Paid in full unless the seller says otherwise. */
	const paid = $derived(paidText.trim() === '' ? totals.gross : Number(paidText) || 0);
	const owed = $derived(Math.max(0, Math.round((totals.gross - paid) * 100) / 100));
	const change = $derived(Math.max(0, Math.round((paid - totals.gross) * 100) / 100));
	const owedProblem = $derived(
		owed > 0 && !customer
			? data.credit
				? m.sales_record_need_customer()
				: m.sales_record_collect_all()
			: null
	);

	const payload = $derived(
		JSON.stringify({
			requestKey,
			customerId: customerId ?? null,
			note: note.trim() || null,
			smsTo: null,
			...sellerPayload(data.seller ? seller : null),
			lines: filled.map((r) => ({
				itemId: r.it!.id,
				uomId: r.line.uomId,
				quantity: r.qty,
				unitPrice: r.line.unitPrice,
				serials: r.it!.trackSerials ? serialList(r.line) : [],
				addMissing: Boolean(shortages.has(r.it!.id) && found[r.it!.id]?.add),
				expiryDate:
					shortages.has(r.it!.id) && r.it!.trackExpiry ? found[r.it!.id]?.expiryDate || null : null
			})),
			payments: method && paid > 0 ? [{ methodId: method.value, amount: paid, reference }] : []
		})
	);

	type Sold = {
		documentId: number;
		number: string;
		change: number;
		notes: string[];
		hasWarranty?: boolean;
	};
	const sold = $derived((form as { sale?: Sold } | null)?.sale);

	function another() {
		lines = [blank()];
		found = {};
		customerId = undefined;
		seller = noSeller();
		paidText = '';
		reference = '';
		receipt = null;
		note = '';
		noting = false;
		requestKey = crypto.randomUUID();
		form = null;
	}
</script>

<svelte:head><title>{m.sales_record_title()}</title></svelte:head>

<div class="mx-auto flex w-full max-w-4xl flex-col gap-6">
	<PageHeader title={m.sales_record_title()} description={m.sales_record_intro()} />

	{#if sold}
		<Notice tone="success">
			<div class="flex flex-col gap-3">
				<strong>{m.sales_record_done({ number: sold.number })}</strong>
				{#if sold.change > 0}<span>{m.sales_record_change({ amount: formatETB(sold.change) })}</span
					>{/if}
				{#each sold.notes as line (line)}<span class="text-sm">{line}</span>{/each}
				<div class="flex flex-wrap gap-2">
					<Button onclick={another}><Plus />{m.sales_record_another()}</Button>
					<Button
						variant="outline"
						href={resolve('/dashboard/pos/receipt/[id]', { id: String(sold.documentId) })}
						target="_blank"><Printer />{m.sales_pos_receipt()}</Button
					>
					{#if sold.hasWarranty}
						<Button
							variant="outline"
							href={resolve('/dashboard/sales/[id]/warranty', { id: String(sold.documentId) })}
							target="_blank"><BadgeCheck />{m.sales_warranty_print_link()}</Button
						>
					{/if}
					<Button
						variant="outline"
						href={resolve('/dashboard/stock/documents/[id]', { id: String(sold.documentId) })}
						>{m.sales_record_view()}</Button
					>
				</div>
			</div>
		</Notice>
	{:else if !data.from}
		<Notice tone="warning">{m.sales_record_no_place()}</Notice>
	{:else if !data.items.length}
		<Notice tone="warning">{m.sales_record_nothing()}</Notice>
	{:else}
		{#if data.locations.length > 1}
			<!-- A GET form: another place sells from another shelf, so the stock figures reload. -->
			<form method="GET" bind:this={fromForm} class="flex max-w-sm flex-col gap-2">
				<Label for="sale-from">{m.sales_record_from()}</Label>
				<ImagePicker
					id="sale-from"
					name="from"
					label={m.sales_record_from()}
					required
					items={data.locations}
					bind:value={
						() => pickedFrom ?? data.from,
						(v) => {
							pickedFrom = Number(v);
							// Wait for the page to update so the hidden input holds the new place.
							tick().then(() => fromForm?.requestSubmit());
						}
					}
				/>
			</form>
		{/if}
		<form
			method="POST"
			action="?/record"
			enctype="multipart/form-data"
			class="flex flex-col gap-6"
			use:enhance={({ formData }) => {
				// Payment line 0 is the only one here; cash comes with no screenshot.
				if (receipt && method?.kind !== 'cash') formData.set('receipt_0', receipt);
				busy = true;
				return async ({ update }) => {
					await update({ reset: false });
					busy = false;
				};
			}}
		>
			<input type="hidden" name="payload" value={payload} />
			<input type="hidden" name="locationId" value={data.from} />
			{#if form && 'refused' in form && form.refused}
				<Notice tone="danger">{form.refused}</Notice>
			{/if}

			<Card.Root>
				<Card.Content class="grid gap-4 sm:grid-cols-2">
					{#if data.seller}
						<div class="sm:col-span-2 {data.customers ? 'order-last' : ''}">
							<SellerField seller={data.seller} bind:value={seller} />
						</div>
					{/if}
					{#if data.customers}
						<div class="flex flex-col gap-2">
							<Label for="sale-customer">{m.sales_record_customer()}</Label>
							<ImagePicker
								id="sale-customer"
								name="customer"
								label={m.sales_record_customer()}
								required={false}
								items={[{ value: 0, name: m.sales_pos_walk_in() }, ...customers]}
								bind:value={() => customerId ?? 0, (v) => (customerId = Number(v) || undefined)}
								create={data.canAddCustomer
									? async (typed) => {
											const made = await newCustomer?.open(typed);
											if (made) {
												addedCustomers.push({
													value: Number(made.value),
													name: made.name,
													priceListId: null
												});
											}
											return made;
										}
									: undefined}
							/>
						</div>
					{/if}
				</Card.Content>
			</Card.Root>

			<section class="flex flex-col gap-3" aria-labelledby="sale-lines" data-tour="sale-lines">
				<h2 id="sale-lines" class="text-lg font-semibold">{m.sales_record_items()}</h2>
				<ul class="flex flex-col gap-3">
					{#each rows as row, i (row.line.key)}
						{@const l = row.line}
						{@const it = row.it}
						<li class="flex flex-col gap-3 rounded-lg border bg-card p-3">
							<div
								class="grid grid-cols-3 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_6rem_8rem_9rem_auto]"
							>
								<div class="col-span-3 flex min-w-0 flex-col gap-1 sm:col-span-1">
									<Label for="line-item-{l.key}">{m.sales_record_item()}</Label>
									<ImagePicker
										id="line-item-{l.key}"
										name="item-{l.key}"
										label={m.sales_record_item()}
										required={false}
										items={itemChoices}
										bind:value={() => l.itemId, (v) => v && pickItem(l, Number(v))}
									/>
									{#if it?.onHand != null}
										<span class="text-xs text-muted-foreground">
											{m.sales_record_in_stock({ quantity: `${it.onHand} ${it.unit}` })}
										</span>
									{/if}
								</div>
								<div class="flex flex-col gap-1">
									<Label for="line-qty-{l.key}">{m.sales_record_qty()}</Label>
									{#if it?.trackSerials}
										<Input id="line-qty-{l.key}" value={row.qty} readonly tabindex={-1} />
									{:else}
										<Input
											id="line-qty-{l.key}"
											type="number"
											inputmode="decimal"
											min="0"
											step="any"
											bind:value={l.quantity}
										/>
									{/if}
								</div>
								<div class="flex flex-col gap-1">
									<Label for="line-unit-{l.key}">{m.sales_record_unit()}</Label>
									{#if it && it.units.length > 1}
										<ImagePicker
											id="line-unit-{l.key}"
											name="unit-{l.key}"
											label={m.sales_record_unit()}
											required
											items={it.units.map((u) => ({ value: u.uomId, name: u.unit }))}
											bind:value={() => l.uomId, (v) => v && pickUnit(l, Number(v))}
										/>
									{:else}
										<Input id="line-unit-{l.key}" value={it?.unit ?? ''} readonly tabindex={-1} />
									{/if}
								</div>
								<div class="flex flex-col gap-1">
									<Label for="line-price-{l.key}">{m.sales_record_price()}</Label>
									<Input
										id="line-price-{l.key}"
										type="number"
										inputmode="decimal"
										min="0"
										step="0.01"
										bind:value={
											() => l.unitPrice,
											(v) => {
												l.unitPrice = Number(v) || 0;
												l.manual = true;
											}
										}
									/>
								</div>
								<Button
									type="button"
									variant="ghost"
									size="icon"
									class="col-span-3 justify-self-end sm:col-span-1"
									aria-label={m.sales_record_remove()}
									disabled={lines.length === 1}
									onclick={() => lines.splice(i, 1)}
								>
									<Trash2 />
								</Button>
							</div>
							{#if it?.trackSerials}
								<div class="flex flex-col gap-2">
									<Label for="line-serials-{l.key}">{m.sales_record_serials()}</Label>
									<ComboboxComp
										id="line-serials-{l.key}"
										name="serial-{l.key}"
										label={m.sales_record_serial_pick()}
										required={false}
										items={serialChoices(l)}
										describedBy="line-serials-hint-{l.key}"
										bind:value={() => undefined, (v) => v && l.serials.push(String(v))}
										create={(typed) => {
											// A number the system has not seen here: the seller says below they have it.
											const serial = typed.trim();
											if (!serial || l.serials.includes(serial)) return;
											l.serials.push(serial);
											return { value: serial, name: serial };
										}}
									/>
									{#if l.serials.length}
										<ul class="flex flex-wrap gap-2">
											{#each l.serials as serial (serial)}
												<li>
													<Badge variant="secondary" class="gap-1 font-mono">
														{serial}
														<button
															type="button"
															class="rounded-sm hover:text-destructive"
															aria-label={m.sales_record_serial_remove({ serial })}
															onclick={() => (l.serials = l.serials.filter((x) => x !== serial))}
															><X class="size-3" /></button
														>
													</Badge>
												</li>
											{/each}
										</ul>
									{/if}
									<span id="line-serials-hint-{l.key}" class="text-xs text-muted-foreground">
										{serialChoices(l).length || l.serials.length
											? m.sales_record_serial_pick_hint()
											: m.sales_record_serial_none()}
									</span>
								</div>
							{/if}
							{#if it && asksOn.has(l.key)}
								{@const gap = shortages.get(it.id)!}
								<MissingStock
									id="line-found-{l.key}"
									name={nameOf(it)}
									unit={it.unit}
									onHand={it.onHand ?? 0}
									{...gap}
									trackExpiry={it.trackExpiry}
									checked={data.stockChecked}
									bind:add={
										() => found[it.id]?.add ?? false,
										(add) => (found[it.id] = { expiryDate: found[it.id]?.expiryDate ?? '', add })
									}
									bind:expiryDate={
										() => found[it.id]?.expiryDate ?? '',
										(expiryDate) => (found[it.id] = { add: found[it.id]?.add ?? false, expiryDate })
									}
								/>
							{/if}
							{#if it}
								<p class="text-end text-sm text-muted-foreground">
									{m.sales_record_amount()}:
									<strong class="text-foreground tabular-nums">{formatETB(row.gross)}</strong>
								</p>
							{/if}
						</li>
					{/each}
				</ul>
				<Button
					type="button"
					variant="outline"
					class="self-start"
					onclick={() => lines.push(blank())}
				>
					<Plus />{m.sales_record_add_line()}
				</Button>
			</section>

			<Card.Root data-tour="sale-payment">
				<Card.Header><Card.Title>{m.sales_record_payment()}</Card.Title></Card.Header>
				<Card.Content class="grid gap-4 sm:grid-cols-2">
					<dl class="grid grid-cols-2 gap-1 text-sm sm:col-span-2">
						<dt class="text-muted-foreground">{m.sales_pos_before_tax()}</dt>
						<dd class="text-end tabular-nums">{formatETB(totals.net)}</dd>
						{#if totals.vat}
							<dt class="text-muted-foreground">{m.sales_vat()}</dt>
							<dd class="text-end tabular-nums">{formatETB(totals.vat)}</dd>
						{/if}
						{#if totals.tot}
							<dt class="text-muted-foreground">{m.sales_tot()}</dt>
							<dd class="text-end tabular-nums">{formatETB(totals.tot)}</dd>
						{/if}
						{#if seller.discountPercent}
							<dt class="text-muted-foreground">{m.commission_sale_promo_line()}</dt>
							<dd class="text-end">
								{m.commission_sale_code_off({ percent: seller.discountPercent })}
							</dd>
						{/if}
						<dt class="text-lg font-semibold">{m.common_total()}</dt>
						<dd class="text-end text-lg font-semibold tabular-nums">{formatETB(totals.gross)}</dd>
					</dl>
					<!-- A business that takes one kind of payment is not asked which. -->
					{#if methods.length > 1}
						<div class="flex flex-col gap-2">
							<Label for="sale-method">{m.sales_record_method()}</Label>
							<ImagePicker
								id="sale-method"
								name="method"
								label={m.sales_record_method()}
								required
								items={methods}
								bind:value={() => method?.value, (v) => v && (methodId = Number(v))}
							/>
						</div>
					{/if}
					<div class="flex flex-col gap-2">
						<Label for="sale-paid">{m.sales_record_paid()}</Label>
						<Input
							id="sale-paid"
							type="number"
							inputmode="decimal"
							min="0"
							step="0.01"
							placeholder={totals.gross.toFixed(2)}
							bind:value={paidText}
						/>
					</div>
					{#if method && method.kind !== 'cash'}
						<div class="flex flex-col gap-2 sm:col-span-2">
							<Label for="sale-reference">{m.sales_record_reference()}</Label>
							<Input
								id="sale-reference"
								bind:value={reference}
								aria-describedby="sale-reference-hint"
							/>
							<span id="sale-reference-hint" class="text-xs text-muted-foreground"
								>{m.sales_record_reference_hint()}</span
							>
						</div>
						<div class="flex flex-col gap-2 sm:col-span-2">
							<Label for="sale-receipt">{m.sales_screenshot_optional()}</Label>
							<ReceiptInput id="sale-receipt" bind:file={receipt} />
						</div>
					{/if}
					{#if noting}
						<div class="flex flex-col gap-2 sm:col-span-2">
							<Label for="sale-note">{m.sales_record_note()}</Label>
							<Textarea id="sale-note" rows={2} bind:value={note} autofocus />
						</div>
					{:else}
						<Button
							type="button"
							variant="link"
							class="justify-self-start px-0 sm:col-span-2"
							onclick={() => (noting = true)}
						>
							<Plus />{m.sales_record_add_note()}
						</Button>
					{/if}
					{#if unanswered.length}
						<p class="text-sm text-destructive sm:col-span-2" role="alert">
							{m.sales_missing_unanswered({
								names: unanswered.map((id) => nameOf(byId.get(id)!)).join(', ')
							})}
						</p>
					{/if}
					{#if sellerIssue}
						<p class="text-sm text-destructive sm:col-span-2" role="alert">{sellerIssue}</p>
					{/if}
					{#if owedProblem}
						<p class="text-sm text-destructive sm:col-span-2" role="alert">{owedProblem}</p>
					{:else if owed > 0 && customer}
						<p class="text-sm sm:col-span-2">
							{m.sales_record_owed({ amount: formatETB(owed), name: customer.name })}
						</p>
					{:else if change > 0}
						<p class="text-sm sm:col-span-2">
							{m.sales_record_change({ amount: formatETB(change) })}
						</p>
					{/if}
				</Card.Content>
				<Card.Footer>
					<Button
						type="submit"
						size="lg"
						disabled={busy ||
							!filled.length ||
							Boolean(owedProblem) ||
							Boolean(sellerIssue) ||
							unanswered.length > 0}
					>
						{#if busy}<LoadingBtn
								name={m.sales_record_saving()}
							/>{:else}{m.sales_record_save()}{/if}
					</Button>
				</Card.Footer>
			</Card.Root>
		</form>
	{/if}
</div>

{#if data.canAddCustomer && data.customers}<NewCustomer bind:this={newCustomer} />{/if}
