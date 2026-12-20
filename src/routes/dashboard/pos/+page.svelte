<script lang="ts">
	import ActionForm from '@nahu/admin-kit/formComponents/ActionForm.svelte';
	import HiddenField from '@nahu/admin-kit/formComponents/HiddenField.svelte';
	import { onMount } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { readPosDraft, draftKey, type PosDraft } from '$lib/posDraft';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import { resolve } from '$app/paths';
	import Banknote from '@lucide/svelte/icons/banknote';
	import Minus from '@lucide/svelte/icons/minus';
	import Pause from '@lucide/svelte/icons/pause';
	import Play from '@lucide/svelte/icons/play';
	import Plus from '@lucide/svelte/icons/plus';
	import Printer from '@lucide/svelte/icons/printer';
	import BadgeCheck from '@lucide/svelte/icons/badge-check';
	import ScanBarcode from '@lucide/svelte/icons/scan-barcode';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import X from '@lucide/svelte/icons/x';
	import * as Dialog from '@nahu/admin-kit/components/ui/dialog/index.js';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { Input } from '@nahu/admin-kit/components/ui/input/index.js';
	import { Label } from '@nahu/admin-kit/components/ui/label/index.js';
	import { Textarea } from '@nahu/admin-kit/components/ui/textarea/index.js';
	import SelectComp from '@nahu/admin-kit/formComponents/SelectComp.svelte';
	import { formatETB } from '@nahu/admin-kit/global';
	import { fileUrl } from '@nahu/admin-kit/files';
	import { ethiopianDateTime } from '@nahu/admin-kit/tableCells';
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

	type Item = NonNullable<typeof data.items>[number];
	type Line = {
		key: number;
		itemId: number;
		uomId: number;
		quantity: number;
		unitPrice: number;
		/** Typed in by the seller: kept when the customer (and so the price list) changes. */
		manual: boolean;
		serials: string;
	};
	type Payment = { methodId: number; amount: number; reference: string };

	/** The shift opens at the first location unless the seller picks another. */
	let shiftLocation = $derived(data.locations?.[0]?.value);
	const items = $derived(data.items ?? []);
	/** The Amharic name in the Amharic interface, where the item has one. */
	const amharic = getLocale() === 'am';
	const nameOf = (it: { name: string; nameAm?: string | null }) =>
		amharic && it.nameAm ? it.nameAm : it.name;
	const byId = $derived(new Map(items.map((i) => [i.id, i])));

	// ── Cart ────────────────────────────────────────────────────────────────────────────────
	let cart = $state<Line[]>([]);
	let customerId = $state(0);
	/** Who sold it and the promo code: when the business uses sales people. */
	let seller = $state(noSeller());
	let note = $state('');
	/** A walk-in who wants the receipt by SMS gives a number. */
	let smsTo = $state('');
	let nextKey = 1;
	let requestKey = $state('');
	let pendingPayload = $state<string | null>(null);
	let recovery = $state<PosDraft | null>(null);
	let ready = $state(false);
	let storageFailed = $state(false);
	let notice = $state('');
	let mobileCart = $state(false);
	let visibleCount = $state(60);
	const storageKey = $derived(
		data.shift && data.orgId ? draftKey(data.orgId, data.user.id, data.shift.id) : null
	);

	onMount(() => {
		requestKey = crypto.randomUUID();
		try {
			recovery = storageKey ? readPosDraft(sessionStorage.getItem(storageKey)) : null;
		} catch {
			storageFailed = true;
		}
		ready = true;
	});

	$effect(() => {
		if (!ready || !storageKey || recovery) return;
		try {
			if (result || (!cart.length && !pendingPayload)) sessionStorage.removeItem(storageKey);
			else
				sessionStorage.setItem(
					storageKey,
					JSON.stringify({
						version: 1,
						savedAt: Date.now(),
						requestKey,
						pendingPayload,
						cart,
						customerId,
						note,
						smsTo,
						payments,
						seller
					})
				);
		} catch {
			storageFailed = true;
		}
	});

	beforeNavigate(({ cancel }) => {
		if (
			(pendingPayload || (cart.length && storageFailed)) &&
			!result &&
			!confirm(m.sales_leave_cart())
		)
			cancel();
	});

	function restoreCart() {
		if (!recovery) return;
		const saved = recovery;
		requestKey = saved.requestKey;
		pendingPayload = saved.pendingPayload;
		cart = saved.cart
			.filter((l) => byId.get(l.itemId)?.units.some((u) => u.uomId === l.uomId))
			.map((l) => ({ ...l, key: nextKey++ }));
		customerId = data.customers?.some((c) => c.value === saved.customerId) ? saved.customerId : 0;
		note = saved.note;
		smsTo = saved.smsTo;
		payments = saved.payments;
		seller = saved.seller ?? noSeller();
		recovery = null;
		notice = pendingPayload ? m.sales_checkout_uncertain() : m.sales_restore_review();
		payOpen = Boolean(pendingPayload);
	}

	function discardCart() {
		if (recovery?.pendingPayload || pendingPayload) {
			restoreCart();
			return;
		}
		if (confirm(m.sales_confirm_clear())) {
			recovery = null;
			newSale();
		}
	}

	const customer = $derived(data.customers?.find((c) => c.value === customerId) ?? null);
	const priceKey = $derived(customer?.priceListId ? String(customer.priceListId) : 'list');

	function listPrice(itemId: number, uomId: number) {
		const key = `${itemId}:${uomId}`;
		const list = data.priceTables?.[priceKey]?.[key] ?? data.priceTables?.list?.[key] ?? null;
		// A promo code's discount comes off the price the line starts at.
		return list === null ? null : promoPrice(list, seller.discountPercent);
	}

	// A new customer may mean a price list, and a promo code a discount: reprice every line the
	// seller did not price by hand.
	$effect(() => {
		void priceKey;
		void seller.discountPercent;
		for (const l of cart) {
			if (!l.manual) l.unitPrice = listPrice(l.itemId, l.uomId) ?? 0;
		}
	});

	function add(it: Item, uomId = it.baseUomId) {
		const same = cart.find((l) => l.itemId === it.id && l.uomId === uomId && !it.trackSerials);
		if (same) {
			same.quantity += 1;
		} else {
			cart.push({
				key: nextKey++,
				itemId: it.id,
				uomId,
				quantity: 1,
				unitPrice: listPrice(it.id, uomId) ?? 0,
				manual: false,
				serials: ''
			});
		}
		result = null;
		notice = m.sales_scan_added({ name: nameOf(it) });
	}

	function setUnit(l: Line, uomId: number) {
		l.uomId = uomId;
		if (!l.manual) l.unitPrice = listPrice(l.itemId, uomId) ?? 0;
	}

	const serialList = (l: Line) =>
		l.serials
			.split(/[\n,]/)
			.map((s) => s.trim())
			.filter(Boolean);

	// ── Totals, as posting will work them out ─────────────────────────────────────────────
	const rows = $derived(
		cart.map((l) => {
			const it = byId.get(l.itemId)!;
			const qty = it?.trackSerials ? serialList(l).length : l.quantity;
			const vat = saleVatRate(data.tax!, it.taxCode as TaxCode);
			const tot = saleTotRate(data.tax!, it.totRate);
			const list = listPrice(l.itemId, l.uomId);
			const off = list && l.unitPrice < list ? Math.round((1 - l.unitPrice / list) * 1000) / 10 : 0;
			return {
				line: l,
				it,
				qty,
				list,
				off,
				tooMuch:
					off > 0 &&
					!data.canDiscount &&
					data.maxDiscountPercent != null &&
					off > data.maxDiscountPercent,
				...lineAmounts(qty, l.unitPrice, vat, tot)
			};
		})
	);
	const sum = (k: 'net' | 'vat' | 'tot' | 'gross') =>
		Math.round(rows.reduce((s, r) => s + r[k], 0) * 100) / 100;
	const totals = $derived({
		net: sum('net'),
		vat: sum('vat'),
		tot: sum('tot'),
		gross: sum('gross')
	});
	/** By item: the seller has the goods though the system shows too few, and the date on them. */
	let found = $state<Record<number, { add: boolean; expiryDate: string }>>({});
	/**
	 * By stocked item: what the cart needs beyond what the system shows here, in the base unit, or
	 * the serial numbers it has never seen here. The seller may say they have it (see `found`).
	 */
	const shortages = $derived.by(() => {
		const out: [number, { short: number; needed: number; unknown: string[] }][] = [];
		for (const id of new Set(cart.map((l) => l.itemId))) {
			const it = byId.get(id);
			if (!it || it.kind !== 'stock' || it.onHand === null) continue;
			const mine = cart.filter((l) => l.itemId === id);
			if (it.trackSerials) {
				const here = new Set(data.serials?.[id] ?? []);
				const unknown = mine.flatMap(serialList).filter((n) => !here.has(n));
				if (unknown.length) out.push([id, { short: unknown.length, needed: 0, unknown }]);
				continue;
			}
			const needed = mine.reduce(
				(sum, l) => sum + l.quantity * (it.units.find((u) => u.uomId === l.uomId)?.factor ?? 1),
				0
			);
			const short = Math.round((needed - it.onHand) * 10000) / 10000;
			if (short > 0) out.push([id, { short, needed, unknown: [] }]);
		}
		return new Map(out);
	});
	/** The first line of each short item: the one that asks. */
	const asksOn = $derived(
		new Set([...shortages.keys()].map((id) => cart.find((l) => l.itemId === id)?.key))
	);
	/** A kit can only be made from what is here: its components are not added at a sale. */
	const kitProblems = $derived(
		[...new Set(cart.map((l) => l.itemId))].flatMap((id) => {
			const it = byId.get(id);
			if (!it || it.kind !== 'kit' || it.onHand === null) return [];
			const needed = cart
				.filter((l) => l.itemId === id)
				.reduce(
					(sum, l) => sum + l.quantity * (it.units.find((u) => u.uomId === l.uomId)?.factor ?? 1),
					0
				);
			return needed > it.onHand + 0.00001
				? [m.sales_cart_stock({ name: nameOf(it), quantity: it.onHand })]
				: [];
		})
	);
	/** Short, and the seller has not said they have it (or not the date an expiring item needs). */
	const unanswered = $derived(
		[...shortages.keys()].filter((id) => {
			const f = found[id];
			return !f?.add || (byId.get(id)?.trackExpiry && !f.expiryDate);
		})
	);
	const problems = $derived([
		...kitProblems,
		...(unanswered.length
			? [
					m.sales_missing_unanswered({
						names: unanswered.map((id) => nameOf(byId.get(id)!)).join(', ')
					})
				]
			: []),
		...rows.flatMap((r) => [
			...(r.it.trackSerials && r.qty === 0
				? [m.sales_pos_problem_serials({ name: nameOf(r.it) })]
				: []),
			...(r.tooMuch
				? [
						m.sales_pos_problem_discount({
							off: r.off,
							name: nameOf(r.it),
							limit: data.maxDiscountPercent ?? 0
						})
					]
				: []),
			...(r.line.unitPrice === 0 && !data.canDiscount
				? [m.sales_pos_problem_no_price({ name: nameOf(r.it) })]
				: [])
		])
	]);

	// ── Finding items ───────────────────────────────────────────────────────────────────────
	let search = $state('');
	let category = $state('');
	let searchBox = $state<HTMLInputElement | null>(null);
	const categories = $derived(
		[...new Set(items.map((i) => i.category).filter(Boolean))].sort() as string[]
	);
	const matches = $derived.by(() => {
		const q = search.trim().toLowerCase();
		return items
			.filter((i) => !category || i.category === category)
			.filter(
				(i) =>
					!q ||
					`${i.name} ${i.nameAm ?? ''} ${i.sku}`.toLowerCase().includes(q) ||
					i.barcodes.some((b) => b.code.toLowerCase() === q)
			);
	});

	const shown = $derived(matches.slice(0, visibleCount));
	$effect(() => {
		void search;
		void category;
		visibleCount = 60;
	});

	/** Enter in the search box: a scanned barcode or typed code adds at once. */
	function onSearchKey(e: KeyboardEvent) {
		if (e.key !== 'Enter') return;
		e.preventDefault();
		const q = search.trim().toLowerCase();
		if (!q) return;
		for (const it of items) {
			const code = it.barcodes.find((b) => b.code.toLowerCase() === q);
			if (code) return (add(it, code.uomId ?? it.baseUomId), (search = ''));
		}
		const bySku = items.find((i) => i.sku.toLowerCase() === q);
		if (bySku) return (add(bySku), (search = ''));
		if (matches.length === 1) return (add(matches[0]), (search = ''));
		notice = m.sales_scan_missing();
	}

	// ── Paying ──────────────────────────────────────────────────────────────────────────────
	let payOpen = $state(false);
	let payments = $state<Payment[]>([]);
	/** By payment line: the transfer's screenshot, posted as `receipt_<line>` with the sale. */
	let receipts = $state<(File | null | undefined)[]>([]);
	let paying = $state(false);
	let result = $state<{
		documentId: number;
		number: string;
		total: number;
		paid: number;
		change: number;
		onCredit: number;
		notes: string[];
		notesFailed: boolean;
		hasWarranty?: boolean;
	} | null>(null);
	let tendered = $state(0);

	const cashMethod = $derived(data.methods?.find((m) => m.kind === 'cash') ?? data.methods?.[0]);
	const paid = $derived(Math.round(payments.reduce((s, p) => s + (p.amount || 0), 0) * 100) / 100);
	const change = $derived(Math.max(0, Math.round((paid - totals.gross) * 100) / 100));
	const remaining = $derived(Math.max(0, Math.round((totals.gross - paid) * 100) / 100));
	const cashChangeValid = $derived(
		change === 0 || payments.some((p) => methodKind(p.methodId) === 'cash' && p.amount >= change)
	);
	const methodKind = (id: number) => data.methods?.find((m) => m.id === id)?.kind;
	const methodItems = $derived(
		(data.methods ?? []).map((method) => ({ value: method.id, name: method.name }))
	);

	function openPay() {
		if (pendingPayload) {
			payOpen = true;
			return;
		}
		if (!cart.length || problems.length || recovery) return;
		payments = [{ methodId: cashMethod?.id ?? 0, amount: totals.gross, reference: '' }];
		payOpen = true;
	}
	const quickCash = $derived(
		[
			...new Set([
				totals.gross,
				...[50, 100, 500, 1000].map((n) => Math.ceil(totals.gross / n) * n)
			])
		]
			.filter((v) => v >= totals.gross)
			.slice(0, 5)
	);

	const sellerIssue = $derived(data.seller ? sellerProblem(seller) : null);

	const payload = $derived(
		JSON.stringify({
			requestKey,
			customerId: customerId || null,
			note: note || null,
			smsTo: smsTo.trim() || null,
			...sellerPayload(data.seller ? seller : null),
			lines: cart.map((l) => {
				const it = byId.get(l.itemId)!;
				const serials = it.trackSerials ? serialList(l) : [];
				const missing = shortages.has(l.itemId) && found[l.itemId]?.add;
				return {
					itemId: l.itemId,
					uomId: l.uomId,
					quantity: it.trackSerials ? serials.length : l.quantity,
					unitPrice: l.unitPrice,
					serials,
					addMissing: Boolean(missing),
					expiryDate: missing && it.trackExpiry ? found[l.itemId]?.expiryDate || null : null
				};
			}),
			payments: payments.map((p) => ({ ...p, amount: Number(p.amount) || 0 }))
		})
	);

	function newSale() {
		requestKey = crypto.randomUUID();
		pendingPayload = null;
		payments = [];
		receipts = [];
		notice = '';
		cart = [];
		found = {};
		customerId = 0;
		seller = noSeller();
		note = '';
		smsTo = '';
		result = null;
		payOpen = false;
		searchBox?.focus();
	}

	let heldOpen = $state(false);
	let holdLabel = $state('');

	function onKey(e: KeyboardEvent) {
		if (e.key === 'F2') {
			e.preventDefault();
			searchBox?.focus();
		} else if (e.key === 'F9') {
			e.preventDefault();
			openPay();
		}
	}
</script>

<svelte:window onkeydown={onKey} />

<svelte:head>
	<title>{m.sales_pos_title()}</title>
</svelte:head>

{#if !data.shift}
	<div class="mx-auto flex max-w-md flex-col gap-4 py-10">
		<PageHeader
			title={data.shifts ? m.sales_pos_open_heading() : m.sales_pos_start_heading()}
			tabTitle={m.sales_pos_title()}
			description={data.shifts ? m.sales_pos_open_intro() : m.sales_pos_start_intro()}
		/>
		{#if form?.refused}<p role="alert" class="text-sm text-destructive">{form.refused}</p>{/if}
		<ActionForm action="?/openShift" class="flex flex-col gap-3" data-tour="pos-open">
			<label class="flex flex-col gap-1 text-sm">
				{m.sales_pos_sells_from()}
				<SelectComp
					name="locationId"
					items={data.locations ?? []}
					bind:value={shiftLocation}
					label={m.sales_pos_sells_from()}
					required
				/>
			</label>
			{#if data.shifts}
				<label class="flex flex-col gap-1 text-sm">
					{m.sales_pos_opening_float()}
					<Input name="openingFloat" type="number" min="0" step="0.01" value="0" />
				</label>
			{/if}
			<Button type="submit"
				><Play />
				{data.shifts ? m.sales_pos_open_shift() : m.sales_pos_start()}</Button
			>
		</ActionForm>
	</div>
{:else}
	<div class="flex flex-col gap-3">
		{#if recovery}
			<div class="rounded-lg border bg-card p-4" role="status">
				<p>{m.sales_draft_notice()}</p>
				<div class="mt-2 flex flex-wrap gap-2">
					<Button onclick={restoreCart}>{m.sales_restore_cart()}</Button
					>{#if !recovery.pendingPayload}<Button variant="outline" onclick={discardCart}
							>{m.sales_discard_cart()}</Button
						>{/if}
				</div>
			</div>
		{/if}
		{#if storageFailed}<p role="status">{m.sales_draft_unavailable()}</p>{/if}
		<p role="status" aria-live="polite" class="text-sm text-muted-foreground">{notice}</p>
		<div class="sticky top-16 z-30 flex gap-2 rounded-lg border bg-background p-2 lg:hidden">
			<Button variant={mobileCart ? 'outline' : 'default'} onclick={() => (mobileCart = false)}
				>{m.sales_catalog()}</Button
			>
			<Button variant={mobileCart ? 'default' : 'outline'} onclick={() => (mobileCart = true)}
				>{m.sales_cart({ count: cart.length })} · {formatETB(totals.gross)}</Button
			>
		</div>
		<div class="flex flex-wrap items-center justify-between gap-2 text-sm" data-tour="pos-shift">
			<p class="text-muted-foreground">
				{#if data.shifts}
					{m.sales_pos_till_at()} <strong class="text-foreground">{data.shift.location}</strong> · {m.sales_pos_shift_opened(
						{ when: ethiopianDateTime(data.shift.openedAt) }
					)}
				{:else}
					{m.sales_pos_selling_from()}
					<strong class="text-foreground">{data.shift.location}</strong>
				{/if}
			</p>
			<div class="flex gap-2">
				<Button variant="outline" size="sm" onclick={() => (heldOpen = true)}>
					<Play />
					{m.sales_pos_held_carts_count({ count: data.held?.length ?? 0 })}
				</Button>
				{#if data.shifts}
					<Button
						variant="outline"
						size="sm"
						href={resolve('/dashboard/pos/shifts/[id]', { id: String(data.shift.id) })}
						>{m.sales_pos_close_shift()}</Button
					>
				{:else}
					<ActionForm action="?/leavePlace">
						<Button type="submit" variant="outline" size="sm">{m.sales_pos_change_place()}</Button>
					</ActionForm>
				{/if}
			</div>
		</div>

		<div
			inert={Boolean(pendingPayload) || Boolean(recovery)}
			class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)]"
		>
			<!-- Items -->
			<section class="min-w-0 flex-col gap-3 {mobileCart ? 'hidden lg:flex' : 'flex'}">
				<div class="relative">
					<ScanBarcode class="absolute top-2.5 left-3 size-5 text-muted-foreground" />
					<Input
						bind:ref={searchBox}
						bind:value={search}
						onkeydown={onSearchKey}
						aria-label={m.sales_pos_search_placeholder()}
						placeholder={m.sales_pos_search_placeholder()}
						class="h-10 pl-10 text-base"
						autofocus
					/>
				</div>
				{#if categories.length > 1}
					<div class="flex max-h-24 flex-wrap gap-1 overflow-y-auto">
						<Button
							size="sm"
							variant={category ? 'outline' : 'default'}
							onclick={() => (category = '')}>{m.common_all()}</Button
						>
						{#each categories as c (c)}
							<Button
								size="sm"
								variant={category === c ? 'default' : 'outline'}
								onclick={() => (category = category === c ? '' : c)}>{c}</Button
							>
						{/each}
					</div>
				{/if}
				<div class="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
					{#each shown as it (it.id)}
						{@const price = listPrice(it.id, it.baseUomId)}
						<button
							type="button"
							onclick={() => add(it)}
							title={m.sales_stock_breakdown({
								physical: it.physical,
								reserved: it.reserved,
								available: it.onHand ?? 0
							})}
							disabled={it.kind === 'kit' && it.onHand !== null && it.onHand <= 0}
							class="flex flex-col items-start gap-1 rounded-lg border p-3 text-left text-sm transition hover:border-primary hover:shadow-sm disabled:opacity-40 {it.kind ===
								'stock' &&
							it.onHand !== null &&
							it.onHand <= 0
								? 'opacity-50 grayscale hover:opacity-100 hover:grayscale-0'
								: ''}"
						>
							{#if it.image}
								<img
									src={fileUrl(it.image)}
									alt=""
									loading="lazy"
									class="h-20 w-full rounded-md bg-muted object-contain"
								/>
							{/if}
							<span class="line-clamp-2 font-medium">{nameOf(it)}</span>
							<span class="text-xs text-muted-foreground">{it.sku}</span>
							<span class="mt-auto flex w-full items-end justify-between gap-1">
								<span class="font-semibold">{price === null ? '—' : formatETB(price)}</span>
								{#if it.onHand === null}
									<span class="text-xs text-muted-foreground"
										>{it.kind === 'kit' ? m.sales_pos_kit() : m.sales_pos_service()}</span
									>
								{:else}
									<span
										class="text-xs {it.onHand <= 0 ? 'text-destructive' : 'text-muted-foreground'}"
										>{it.kind === 'stock' && it.onHand <= 0
											? m.sales_out_of_stock()
											: `${it.onHand} ${it.kind === 'kit' ? m.sales_pos_can_be_made() : it.unit}`}</span
									>
								{/if}
							</span>
						</button>
					{:else}
						<p class="col-span-full py-8 text-center text-muted-foreground">
							{m.sales_pos_nothing_matches()}
						</p>
					{/each}
				</div>
				<p class="text-sm text-muted-foreground">
					{m.admin_home_preview_count({ shown: shown.length, total: matches.length })}
				</p>
				{#if shown.length < matches.length}<Button
						variant="outline"
						onclick={() => (visibleCount += 60)}>{m.sales_show_more()}</Button
					>{/if}
			</section>

			<!-- Cart -->
			<section
				class="flex-col gap-3 rounded-lg border p-3 lg:sticky lg:top-20 lg:self-start {mobileCart
					? 'flex'
					: 'hidden lg:flex'}"
			>
				{#if data.seller}
					<SellerField seller={data.seller} bind:value={seller} idPrefix="pos" compact />
				{/if}
				{#if data.customers}
					<label class="flex flex-col gap-1 text-sm">
						{m.sales_pos_customer_optional()}
						<SelectComp
							name=""
							items={[{ value: 0, name: m.sales_pos_walk_in() }, ...data.customers]}
							bind:value={customerId}
							label={m.sales_pos_customer_optional()}
						/>
					</label>
				{/if}

				<ul class="flex max-h-[45vh] flex-col divide-y overflow-y-auto">
					{#each rows as r (r.line.key)}
						<li class="flex flex-col gap-1 py-2">
							<div class="flex items-start justify-between gap-2">
								<span class="text-sm font-medium">{nameOf(r.it)}</span>
								<Button
									variant="ghost"
									size="icon"
									aria-label={m.sales_pos_remove_item({ name: nameOf(r.it) })}
									class="size-6 text-muted-foreground hover:text-destructive"
									onclick={() => (cart = cart.filter((l) => l.key !== r.line.key))}
									><Trash2 class="size-4" /></Button
								>
							</div>
							<div class="flex flex-wrap items-center gap-2">
								{#if r.it.trackSerials}
									<Textarea
										bind:value={r.line.serials}
										rows={2}
										placeholder={m.sales_pos_serials_placeholder()}
										aria-label={m.sales_pos_serials_of({ name: nameOf(r.it) })}
										class="min-h-0 w-44 px-2 py-1 font-mono text-xs md:text-xs"
									/>
								{:else}
									<div class="flex items-center">
										<Button
											size="icon"
											variant="outline"
											class="size-8"
											aria-label={m.sales_pos_one_less()}
											onclick={() => (r.line.quantity = Math.max(0.001, r.line.quantity - 1))}
											><Minus /></Button
										>
										<Input
											type="number"
											min="0"
											step="any"
											bind:value={r.line.quantity}
											aria-label={m.sales_pos_quantity_of({ name: nameOf(r.it) })}
											class="h-8 w-16 rounded-none border-x-0 px-1 text-center shadow-none"
										/>
										<Button
											size="icon"
											variant="outline"
											class="size-8"
											aria-label={m.sales_pos_one_more()}
											onclick={() => (r.line.quantity += 1)}><Plus /></Button
										>
									</div>
								{/if}
								{#if r.it.units.length > 1}
									<div class="w-24">
										<Label for="unit-{r.line.key}" class="sr-only">{m.common_unit()}</Label>
										<SelectComp
											id="unit-{r.line.key}"
											name=""
											items={r.it.units.map((u) => ({ value: u.uomId, name: u.unit }))}
											value={r.line.uomId}
											onValueChange={(next: string) => setUnit(r.line, Number(next))}
											label={m.common_unit()}
										/>
									</div>
								{:else}
									<span class="text-xs text-muted-foreground">{r.it.unit}</span>
								{/if}
								<span class="text-xs text-muted-foreground">×</span>
								<Input
									type="number"
									min="0"
									step="0.01"
									value={r.line.unitPrice}
									oninput={(e) => {
										r.line.unitPrice = Number(e.currentTarget.value) || 0;
										r.line.manual = true;
									}}
									aria-label={m.sales_pos_price_of({ name: nameOf(r.it) })}
									aria-invalid={r.tooMuch || undefined}
									class="h-8 w-24 px-2 text-right"
								/>
								<span class="ml-auto text-sm font-medium">{formatETB(r.gross)}</span>
							</div>
							{#if r.off > 0}
								<span class="text-xs {r.tooMuch ? 'text-destructive' : 'text-muted-foreground'}"
									>{m.sales_pos_percent_off({ off: r.off, list: formatETB(r.list) })}</span
								>
							{/if}
							{#if asksOn.has(r.line.key)}
								{@const id = r.it.id}
								<MissingStock
									id="cart-found-{r.line.key}"
									name={nameOf(r.it)}
									unit={r.it.unit}
									onHand={r.it.onHand ?? 0}
									{...shortages.get(id)!}
									trackExpiry={r.it.trackExpiry}
									checked={data.stockChecked ?? false}
									compact
									bind:add={
										() => found[id]?.add ?? false,
										(add) => (found[id] = { expiryDate: found[id]?.expiryDate ?? '', add })
									}
									bind:expiryDate={
										() => found[id]?.expiryDate ?? '',
										(expiryDate) => (found[id] = { add: found[id]?.add ?? false, expiryDate })
									}
								/>
							{/if}
						</li>
					{:else}
						<li class="py-8 text-center text-sm text-muted-foreground">
							{m.sales_pos_cart_empty()}
						</li>
					{/each}
				</ul>

				<dl class="grid grid-cols-2 gap-1 border-t pt-2 text-sm">
					<dt class="text-muted-foreground">{m.sales_pos_before_tax()}</dt>
					<dd class="text-right">{formatETB(totals.net)}</dd>
					{#if totals.vat}
						<dt class="text-muted-foreground">{m.sales_vat()}</dt>
						<dd class="text-right">{formatETB(totals.vat)}</dd>
					{/if}
					{#if totals.tot}
						<dt class="text-muted-foreground">{m.sales_tot()}</dt>
						<dd class="text-right">{formatETB(totals.tot)}</dd>
					{/if}
					<dt class="text-lg font-semibold">{m.common_total()}</dt>
					<dd class="text-right text-lg font-semibold">{formatETB(totals.gross)}</dd>
				</dl>

				{#each problems as p (p)}<p class="text-xs text-destructive">{p}</p>{/each}

				<div class="grid grid-cols-[auto_auto_1fr] gap-2">
					<Button
						variant="outline"
						onclick={discardCart}
						disabled={!cart.length}
						aria-label={m.sales_pos_clear_cart()}><X /></Button
					>
					<ActionForm
						action="?/hold"
						submit={() =>
							async ({ result: r, update }) => {
								if (r.type === 'success') newSale();
								await update({ reset: false });
							}}
					>
						<HiddenField name="cart" value={JSON.stringify({ cart, customerId, note })} />
						<HiddenField name="customerId" value={customerId} />
						<HiddenField
							name="label"
							value={holdLabel ||
								m.sales_pos_hold_label({
									customer: customer?.name ?? m.sales_pos_walk_in(),
									count: cart.length
								})}
						/>
						<Button type="submit" variant="outline" disabled={!cart.length}
							><Pause /> {m.sales_pos_hold()}</Button
						>
					</ActionForm>
					<Button
						size="lg"
						onclick={openPay}
						disabled={!cart.length || problems.length > 0}
						class="text-base"
					>
						<Banknote />
						{m.sales_pos_pay({ amount: formatETB(totals.gross) })}
					</Button>
				</div>
				<Input
					bind:value={note}
					aria-label={m.sales_pos_note_placeholder()}
					placeholder={m.sales_pos_note_placeholder()}
					class="h-8 text-sm"
				/>
			</section>
		</div>
	</div>

	<!-- Payment -->
	<Dialog.Root bind:open={payOpen}>
		<Dialog.Content class="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
			<Dialog.Header>
				<Dialog.Title
					>{result
						? m.sales_pos_sold({ number: result.number })
						: m.sales_pos_take({ amount: formatETB(totals.gross) })}</Dialog.Title
				>
			</Dialog.Header>

			{#if result}
				<div class="flex flex-col gap-3">
					{#if result.change > 0}
						<p class="rounded-md bg-emerald-500/10 p-4 text-center text-2xl font-semibold">
							{m.sales_pos_change({ amount: formatETB(result.change) })}
						</p>
					{/if}
					{#if result.onCredit > 0}
						<p class="text-sm">
							{m.sales_pos_went_on_account({
								amount: formatETB(result.onCredit),
								customer: customer?.name ?? ''
							})}
						</p>
					{/if}
					{#each result.notes as n (n)}
						<p class="text-sm {result.notesFailed ? 'text-destructive' : 'text-muted-foreground'}">
							{n}
						</p>
					{/each}
					<div class="flex gap-2">
						<Button
							href="{resolve('/dashboard/pos/receipt/[id]', {
								id: String(result.documentId)
							})}?tendered={tendered}&change={result.change}"
							target="_blank"
							variant="outline"><Printer /> {m.sales_pos_receipt()}</Button
						>
						{#if result.hasWarranty}
							<Button
								href={resolve('/dashboard/sales/[id]/warranty', { id: String(result.documentId) })}
								target="_blank"
								variant="outline"><BadgeCheck /> {m.sales_warranty_short()}</Button
							>
						{/if}
						<Button class="flex-1" onclick={newSale}>{m.sales_pos_new_sale()}</Button>
					</div>
				</div>
			{:else}
				<ActionForm
					action="?/checkout"
					enctype="multipart/form-data"
					class="flex flex-col gap-3"
					submit={({ formData }) => {
						pendingPayload ??= payload;
						formData.set('payload', pendingPayload);
						payments.forEach((p, i) => {
							const file = receipts[i];
							if (file && methodKind(p.methodId) !== 'cash') formData.set(`receipt_${i}`, file);
						});
						paying = true;
						tendered = paid;
						return async ({ result: r, update }) => {
							paying = false;
							if (r.type === 'success' && r.data?.sale) {
								result = r.data.sale as typeof result;
								pendingPayload = null;
							} else if (r.type === 'failure' && r.status < 500) {
								pendingPayload = null;
								requestKey = crypto.randomUUID();
							} else {
								notice = m.sales_checkout_uncertain();
								return;
							}
							await update({ reset: false });
						};
					}}
				>
					<HiddenField name="payload" value={payload} />
					<fieldset disabled={paying || Boolean(pendingPayload)} class="contents">
						{#each payments as p, i (i)}
							<div class="grid grid-cols-[1fr_120px_auto] items-center gap-2">
								<div>
									<Label for="method-{i}" class="sr-only">{m.common_method()}</Label>
									<SelectComp
										id="method-{i}"
										name=""
										items={methodItems}
										bind:value={p.methodId}
										label={m.common_method()}
										disabled={paying || Boolean(pendingPayload)}
									/>
								</div>
								<Input
									type="number"
									min="0"
									step="0.01"
									aria-label={m.common_amount()}
									bind:value={p.amount}
									class="h-10 text-right"
								/>
								<Button
									variant="ghost"
									size="icon"
									aria-label={m.sales_pos_remove_payment()}
									disabled={payments.length === 1}
									onclick={() => {
										payments = payments.filter((_, j) => j !== i);
										receipts = receipts.filter((_, j) => j !== i);
									}}><X /></Button
								>
								{#if methodKind(p.methodId) !== 'cash'}
									<Input
										bind:value={p.reference}
										aria-label={m.sales_reference_placeholder()}
										placeholder={m.sales_reference_placeholder()}
										class="col-span-3 h-9"
									/>
									<div class="col-span-3">
										<ReceiptInput bind:file={receipts[i]} />
									</div>
								{/if}
							</div>
						{/each}
						<div class="flex flex-wrap gap-2">
							{#each quickCash as v (v)}
								<Button
									size="sm"
									variant="outline"
									onclick={() => {
										const cash = payments.find((p) => methodKind(p.methodId) === 'cash');
										if (cash) cash.amount = v;
										else payments.push({ methodId: cashMethod?.id ?? 0, amount: v, reference: '' });
									}}>{formatETB(v)}</Button
								>
							{/each}
							<Button
								size="sm"
								variant="ghost"
								onclick={() =>
									payments.push({
										methodId:
											data.methods?.find((method) => method.kind !== 'cash')?.id ??
											cashMethod?.id ??
											0,
										amount: remaining,
										reference: ''
									})}><Plus /> {m.sales_pos_split()}</Button
							>
						</div>

						{#if data.smsReceipts}
							<Input
								bind:value={smsTo}
								type="tel"
								aria-label={m.sales_pos_sms_placeholder()}
								placeholder={m.sales_pos_sms_placeholder()}
								class="h-9"
							/>
						{/if}
					</fieldset>
					<p class="text-sm text-muted-foreground">{m.sales_cash_change_hint()}</p>
					<dl class="grid grid-cols-2 gap-1 text-sm">
						<dt>{m.sales_paid()}</dt>
						<dd class="text-right">{formatETB(paid)}</dd>
						{#if change > 0}
							<dt class="font-semibold">{m.sales_change()}</dt>
							<dd class="text-right text-lg font-semibold">{formatETB(change)}</dd>
						{/if}
						{#if remaining > 0}
							<dt class="font-semibold {customerId ? '' : 'text-destructive'}">
								{customerId ? m.sales_pos_on_account() : m.sales_pos_still_to_collect()}
							</dt>
							<dd class="text-right font-semibold">{formatETB(remaining)}</dd>
						{/if}
					</dl>
					{#if remaining > 0 && !customerId}
						<p class="text-xs text-muted-foreground">
							{m.sales_pos_collect_rest()}
						</p>
					{/if}
					{#if sellerIssue}<p role="alert" class="text-sm text-destructive">{sellerIssue}</p>{/if}
					{#if form?.refused}<p role="alert" class="text-sm text-destructive">
							{form.refused}
						</p>{/if}
					<Button
						type="submit"
						size="lg"
						disabled={paying ||
							!ready ||
							(!pendingPayload &&
								(!cashChangeValid || Boolean(sellerIssue) || (remaining > 0 && !customerId)))}
						class="text-base">{paying ? m.sales_pos_completing() : m.sales_pos_complete()}</Button
					>
				</ActionForm>
				{#if pendingPayload}
					<p role="alert" class="mt-3 text-sm">{m.sales_checkout_uncertain()}</p>
					<ActionForm
						action="?/status"
						submit={() =>
							async ({ result: r }) => {
								if (r.type === 'success' && r.data?.sale) {
									result = r.data.sale as typeof result;
									pendingPayload = null;
								} else notice = m.sales_checkout_not_found();
							}}
						><HiddenField name="requestKey" value={requestKey} /><Button
							type="submit"
							variant="outline">{m.sales_check_status()}</Button
						></ActionForm
					>
				{/if}
			{/if}
		</Dialog.Content>
	</Dialog.Root>

	<!-- Held carts -->
	<Dialog.Root bind:open={heldOpen}>
		<Dialog.Content class="sm:max-w-md">
			<Dialog.Header><Dialog.Title>{m.sales_pos_held_carts()}</Dialog.Title></Dialog.Header>
			<Input
				bind:value={holdLabel}
				aria-label={m.sales_pos_hold_name_placeholder()}
				placeholder={m.sales_pos_hold_name_placeholder()}
			/>
			<ul class="flex flex-col divide-y">
				{#each data.held ?? [] as h (h.id)}
					<li class="flex items-center justify-between gap-2 py-2 text-sm">
						<span>
							{h.label ?? m.sales_pos_cart_number({ id: h.id })}
							<span class="block text-xs text-muted-foreground"
								>{h.by ?? '—'} · {ethiopianDateTime(h.createdAt)}</span
							>
						</span>
						<ActionForm
							action="?/take"
							submit={() =>
								async ({ result: r, update }) => {
									if (r.type === 'success' && r.data?.taken) {
										const taken = r.data.taken as {
											cart: Line[];
											customerId: number;
											note: string;
										};
										cart = taken.cart.map((l) => ({ ...l, key: nextKey++ }));
										customerId = taken.customerId ?? 0;
										note = taken.note ?? '';
										heldOpen = false;
									}
									await update({ reset: false });
								}}
						>
							<HiddenField name="id" value={h.id} />
							<Button type="submit" size="sm" disabled={cart.length > 0}
								>{m.sales_pos_take_cart()}</Button
							>
						</ActionForm>
					</li>
				{:else}
					<li class="py-4 text-center text-sm text-muted-foreground">{m.sales_pos_no_held()}</li>
				{/each}
			</ul>
			{#if cart.length}
				<p class="text-xs text-muted-foreground">{m.sales_pos_finish_first()}</p>
			{/if}
		</Dialog.Content>
	</Dialog.Root>
{/if}
