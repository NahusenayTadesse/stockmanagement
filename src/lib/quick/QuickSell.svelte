<script lang="ts">
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import ScanBarcode from '@lucide/svelte/icons/scan-barcode';
	import Search from '@lucide/svelte/icons/search';
	import ShoppingBag from '@lucide/svelte/icons/shopping-bag';
	import Check from '@lucide/svelte/icons/check';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { Input } from '@nahu/admin-kit/components/ui/input/index.js';
	import * as Sheet from '@nahu/admin-kit/components/ui/sheet/index.js';
	import * as Dialog from '@nahu/admin-kit/components/ui/dialog/index.js';
	import { formatETB } from '@nahu/admin-kit/global';
	import QuickReceipt from './QuickReceipt.svelte';
	import Scanner from './Scanner.svelte';
	import { photoUrl } from './photo';
	import { cents } from '$lib/money';
	import { lineAmounts, saleTotRate, saleVatRate } from '$lib/taxRules';
	import {
		byBarcode,
		checkDiscount,
		findItems,
		lowestPrice,
		leftOf,
		quote,
		sellsWholesale,
		suggestedTier,
		type QuickItem,
		type Tier
	} from '$lib/quick';
	import { nameOf, problemOf, shown, toNum } from './ui';
	import type { QuickStore } from './store.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { onMount, untrack } from 'svelte';

	let { store, onAddItem }: { store: QuickStore; onAddItem: () => void } = $props();

	const shop = $derived(store.state);
	/** One line of the sale being made: the price is typed only by who may discount. */
	type Line = { itemId: number; quantity: string; tier: Tier | null; price: string };

	let search = $state('');
	let lines = $state<Line[]>([]);
	let reviewing = $state(false);
	let scanning = $state(false);
	let scanProblem = $state('');
	let canScan = $state(false);
	let notice = $state('');

	let pay = $state<'cash' | 'transfer'>('cash');
	let bank = $state('');
	let screenshot = $state<File | null>(null);
	let saleState = $state<{ total: number; sent: boolean } | null>(null);
	let busy = $state(false);
	/** Why the server would not take the sale just made, shown above the sell button. */
	let refused = $state('');

	onMount(() => {
		const last = store.remembered.bank() ?? '';
		bank = shop.accounts.some((a) => a.value === last) ? last : '';
		canScan = 'BarcodeDetector' in globalThis;
	});

	const shownItems = $derived(findItems(shop.items, search));
	/** Once any item has a photo, they are picked by sight, from a grid of pictures. */
	const anyImages = $derived(shop.items.some((i) => i.image));
	const lineOf = (id: number) => lines.find((l) => l.itemId === id);

	const detail = $derived(
		// An item a refresh has taken away (deleted, or no longer for sale) leaves the sale with it.
		lines.flatMap((l) => {
			const it = shop.items.find((i) => i.id === l.itemId);
			if (!it) return [];
			const qty = toNum(l.quantity);
			const tier: Tier = l.tier ?? suggestedTier(it, qty);
			const q = quote(it, tier, qty);
			const override = tier === 'retail' && l.price.trim() !== '' ? toNum(l.price) : null;
			const unitPrice =
				override !== null && Number.isFinite(override) ? override : q.ok ? q.unitPrice : 0;
			const vat = saleVatRate(shop.tax, it.taxCode);
			const tot = saleTotRate(shop.tax, it.totRate);
			const amounts = lineAmounts(Number.isFinite(qty) ? qty : 0, unitPrice, vat, tot);
			const left = leftOf(it, store.waiting);
			// A price below the list price is a haggled one: it may not lose the shop money. The
			// buying price is on the phone only for who may see profit; the server checks the rest.
			const cut = tier === 'retail' && override !== null && Number.isFinite(override);
			const floor = cut
				? checkDiscount(unitPrice, it.price, it.cost, shop.minProfitPercent ?? null)
				: null;
			const lowest = lowestPrice(it.cost, shop.minProfitPercent ?? null);
			return [
				{
					line: l,
					it,
					qty,
					tier,
					q,
					unitPrice,
					amounts,
					lowest,
					off:
						cut && it.price !== null && unitPrice > 0 && unitPrice < it.price
							? {
									amount: cents((it.price - unitPrice) * (Number.isFinite(qty) ? qty : 0)),
									percent: Math.round(((it.price - unitPrice) / it.price) * 1000) / 10
								}
							: null,
					problem: q.ok
						? override !== null && !(override >= 0)
							? m.quick_problem_no_price()
							: floor && !floor.ok
								? floor.reason === 'below_cost'
									? m.quick_discount_below_cost({
											price: formatETB(unitPrice),
											cost: formatETB(floor.cost),
											lowest: formatETB(floor.lowest)
										})
									: m.quick_discount_thin({
											percent: shop.minProfitPercent ?? 0,
											price: formatETB(unitPrice),
											lowest: formatETB(floor.lowest)
										})
								: null
						: problemOf(q, it.wholesaleMin),
					short: left !== null && Number.isFinite(qty) && qty > left ? left : null
				}
			];
		})
	);
	const gross = $derived(detail.reduce((s, d) => s + d.amounts.gross, 0));
	const taxed = $derived(detail.some((d) => d.amounts.vat > 0 || d.amounts.tot > 0));
	const count = $derived(detail.length);
	const stuck = $derived(
		detail.find((d) => d.problem) ??
			(pay === 'transfer' && !bank
				? { problem: shop.accounts.length ? m.quick_problem_account() : m.quick_problem_bank() }
				: null)
	);

	// Changing the cart (a lower price, say) answers a refusal: it is no longer the sale refused.
	$effect(() => {
		void lines.map((l) => [l.itemId, l.quantity, l.price, l.tier]);
		untrack(() => (refused = ''));
	});

	function add(it: QuickItem, quantity = 1) {
		const have = lineOf(it.id);
		if (have) have.quantity = shown((toNum(have.quantity) || 0) + quantity);
		else lines.push({ itemId: it.id, quantity: shown(quantity), tier: null, price: '' });
	}
	// An item just added in the Stock tab, to be sold next: it goes into the sale as this tab opens.
	$effect(() => {
		const id = store.sellItemId;
		const it = id === null ? undefined : shop.items.find((i) => i.id === id);
		if (!it) return;
		store.sellItemId = null;
		untrack(() => add(it));
	});

	function addAnItem() {
		store.openNewItem = true;
		onAddItem();
	}

	function step(it: QuickItem, by: number) {
		const have = lineOf(it.id);
		if (!have) return;
		const next = Math.round(((toNum(have.quantity) || 0) + by) * 10000) / 10000;
		if (next <= 0) lines = lines.filter((l) => l.itemId !== it.id);
		else have.quantity = shown(next);
	}
	function remove(id: number) {
		lines = lines.filter((l) => l.itemId !== id);
		if (!lines.length) reviewing = false;
	}

	/** A scanned or typed code that names one item goes straight into the sale. */
	function code(text: string) {
		const it = byBarcode(shop.items, text);
		if (!it) {
			notice = m.quick_scan_none({ code: text });
			return false;
		}
		notice = '';
		add(it);
		search = '';
		return true;
	}

	async function sell() {
		if (!detail.length || stuck || busy) return;
		busy = true;
		try {
			const total = gross;
			const made = await store.sell(
				{
					locationId: shop.locationId!,
					lines: detail.map((d) => ({
						itemId: d.it.id,
						name: nameOf(d.it),
						unit: d.it.unit,
						quantity: d.qty,
						unitPrice: d.unitPrice,
						tier: d.tier
					})),
					pay,
					bank: pay === 'transfer' ? bank : null,
					total
				},
				pay === 'transfer' ? screenshot : null,
				screenshot?.name
			);
			// Refused at once (a price too low, say): not a sale, so the cart stays to be fixed.
			const refusal = store.refused.find((s) => s.id === made.id);
			if (refusal) {
				refused = refusal.error ?? '';
				await store.discard(made.id);
				return;
			}
			refused = '';
			saleState = { total, sent: !store.queue.some((s) => s.id === made.id) };
			lines = [];
			pay = 'cash';
			screenshot = null;
		} finally {
			busy = false;
		}
	}

	function again() {
		// Every sale starts as cash: a transfer is something the seller chooses, never carries over.
		pay = 'cash';
		saleState = null;
		refused = '';
		reviewing = false;
		search = '';
	}
</script>

<div class="flex flex-col gap-3">
	<div class="flex gap-2">
		<div class="relative flex-1">
			<Search
				class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
			/>
			<Input
				type="search"
				class="h-11 pl-9"
				placeholder={m.quick_search()}
				aria-label={m.quick_search()}
				bind:value={search}
				onkeydown={(e) => {
					if (e.key === 'Enter' && search.trim() && code(search)) e.preventDefault();
				}}
			/>
		</div>
		{#if shop.can.items}
			<Button variant="outline" class="h-11" aria-label={m.quick_add_item()} onclick={addAnItem}>
				<Plus />
				<span class="hidden sm:inline">{m.quick_add_item()}</span>
			</Button>
		{/if}
		{#if shop.features.barcodes && canScan}
			<Button
				variant="outline"
				class="h-11"
				onclick={() => {
					scanProblem = '';
					scanning = true;
				}}
			>
				<ScanBarcode />
				<span class="sr-only sm:not-sr-only">{m.quick_scan()}</span>
			</Button>
		{/if}
	</div>

	{#if notice}<p class="text-sm text-destructive" role="alert">{notice}</p>{/if}

	{#if !shop.items.length}
		<div
			class="flex flex-col items-center gap-4 rounded-lg border border-dashed p-8 text-center text-muted-foreground"
		>
			<p>{m.quick_empty()}</p>
			{#if shop.can.items}
				<Button class="h-14 w-full text-base sm:w-auto sm:px-8" onclick={addAnItem}>
					<Plus class="size-5" />
					{m.quick_add_first()}
				</Button>
			{/if}
		</div>
	{:else if !shownItems.length}
		<p class="p-6 text-center text-muted-foreground">{m.quick_no_match()}</p>
	{/if}

	{#if anyImages}
		<!-- With pictures, the items are picked by sight: a grid of photos to tap. -->
		<ul class="grid grid-cols-2 gap-3 pb-24 sm:grid-cols-3">
			{#each shownItems as it (it.id)}
				{@const line = lineOf(it.id)}
				{@const left = leftOf(it, store.waiting)}
				<li
					class="relative flex flex-col overflow-hidden rounded-xl border bg-card {line
						? 'ring-2 ring-primary'
						: ''}"
				>
					<button type="button" class="flex flex-col text-left" onclick={() => add(it)}>
						<span
							class="flex aspect-square w-full items-center justify-center bg-muted text-4xl font-semibold text-muted-foreground"
						>
							{#if it.image}
								<img
									src={photoUrl(it.image)}
									alt=""
									loading="lazy"
									class="size-full object-cover"
								/>
							{:else}
								{nameOf(it).charAt(0).toUpperCase()}
							{/if}
						</span>
						<span class="flex flex-col gap-0.5 p-2.5">
							<span class="line-clamp-2 text-sm leading-tight font-medium">{nameOf(it)}</span>
							<span class="text-sm font-semibold">
								{#if it.price}{formatETB(it.price)}{:else}{m.quick_no_price()}{/if}
							</span>
							{#if left !== null}
								<span class="text-xs {left <= 0 ? 'text-destructive' : 'text-muted-foreground'}">
									{left < 0
										? m.quick_left_none({ count: shown(left) })
										: m.quick_left({ count: shown(left), unit: it.unit })}
								</span>
							{/if}
						</span>
					</button>
					{#if line}
						<div class="flex items-center gap-1 border-t p-1.5">
							<Button
								variant="outline"
								size="icon"
								class="size-10"
								aria-label="−"
								onclick={() => step(it, -1)}><Minus /></Button
							>
							<Input
								type="text"
								inputmode="decimal"
								class="h-10 min-w-0 flex-1 text-center"
								aria-label={m.quick_qty()}
								bind:value={line.quantity}
							/>
							<Button
								variant="outline"
								size="icon"
								class="size-10"
								aria-label="+"
								onclick={() => step(it, 1)}><Plus /></Button
							>
						</div>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<ul class="flex flex-col gap-2 pb-24">
			{#each shownItems as it (it.id)}
				{@const line = lineOf(it.id)}
				{@const left = leftOf(it, store.waiting)}
				<li class="flex items-center gap-3 rounded-lg border bg-card p-3">
					<button
						type="button"
						class="flex min-w-0 flex-1 flex-col items-start text-left"
						onclick={() => add(it)}
					>
						<span class="w-full truncate font-medium">{nameOf(it)}</span>
						<span class="text-sm text-muted-foreground">
							{#if it.price}{formatETB(it.price)}{:else}{m.quick_no_price()}{/if}
							{#if sellsWholesale(it)}
								· {m.quick_wholesale_from({ min: it.wholesaleMin })} {formatETB(it.wholesale ?? 0)}
							{/if}
						</span>
						{#if left !== null}
							<span class="text-xs {left <= 0 ? 'text-destructive' : 'text-muted-foreground'}">
								{left < 0
									? m.quick_left_none({ count: shown(left) })
									: m.quick_left({ count: shown(left), unit: it.unit })}
							</span>
						{/if}
					</button>
					{#if line}
						<div class="flex items-center gap-1">
							<Button
								variant="outline"
								size="icon"
								class="size-11"
								aria-label="−"
								onclick={() => step(it, -1)}><Minus /></Button
							>
							<Input
								type="text"
								inputmode="decimal"
								class="h-11 w-16 text-center"
								aria-label={m.quick_qty()}
								bind:value={line.quantity}
							/>
							<Button
								variant="outline"
								size="icon"
								class="size-11"
								aria-label="+"
								onclick={() => step(it, 1)}><Plus /></Button
							>
						</div>
					{:else}
						<Button size="icon" class="size-11 rounded-full" aria-label="+" onclick={() => add(it)}
							><Plus /></Button
						>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	{#if shop.hidden}
		<p class="pb-24 text-xs text-muted-foreground">{m.quick_hidden({ count: shop.hidden })}</p>
	{/if}
</div>

{#if count}
	<div
		class="fixed inset-x-0 bottom-16 z-30 mx-auto max-w-2xl px-3"
		style="bottom: calc(4rem + env(safe-area-inset-bottom))"
	>
		<Button
			class="h-14 w-full justify-between text-base shadow-lg"
			onclick={() => (reviewing = true)}
		>
			<span class="flex items-center gap-2"><ShoppingBag />{m.quick_cart_count({ count })}</span>
			<span>{m.quick_review()} · {formatETB(gross)}</span>
		</Button>
	</div>
{/if}

<Sheet.Root
	open={reviewing || saleState !== null}
	onOpenChange={(open) => {
		if (!open) again();
	}}
>
	<Sheet.Content side="bottom" class="max-h-[92dvh] gap-3 overflow-y-auto rounded-t-2xl p-4">
		{#if saleState}
			<div class="flex flex-col items-center gap-3 py-6 text-center">
				<div
					class="flex size-14 items-center justify-center rounded-full bg-green-100 text-green-700"
				>
					<Check class="size-8" />
				</div>
				<Sheet.Title class="text-xl">{m.quick_sold()} · {formatETB(saleState.total)}</Sheet.Title>
				<Sheet.Description>
					{saleState.sent ? m.quick_sold_sent() : m.quick_sold_saved()}
				</Sheet.Description>
				<Button class="h-12 w-full" onclick={again}>{m.quick_new_sale()}</Button>
			</div>
		{:else}
			<Sheet.Header class="p-0">
				<Sheet.Title>{m.quick_review()}</Sheet.Title>
				<Sheet.Description class="sr-only">{m.quick_cart_count({ count })}</Sheet.Description>
			</Sheet.Header>

			<ul class="flex flex-col gap-3">
				{#each detail as d (d.it.id)}
					<li class="flex flex-col gap-2 rounded-lg border p-3">
						<div class="flex items-start justify-between gap-2">
							<span class="font-medium">{nameOf(d.it)}</span>
							<Button
								variant="ghost"
								size="icon"
								class="-mt-1 -mr-1 size-9"
								aria-label={m.quick_remove()}
								onclick={() => remove(d.it.id)}><Trash2 /></Button
							>
						</div>
						<div class="flex flex-wrap items-center gap-2">
							<div class="flex items-center gap-1">
								<Button
									variant="outline"
									size="icon"
									class="size-10"
									aria-label="−"
									onclick={() => step(d.it, -1)}><Minus /></Button
								>
								<Input
									type="text"
									inputmode="decimal"
									class="h-10 w-20 text-center"
									aria-label={m.quick_qty()}
									bind:value={d.line.quantity}
								/>
								<Button
									variant="outline"
									size="icon"
									class="size-10"
									aria-label="+"
									onclick={() => step(d.it, 1)}><Plus /></Button
								>
								<span class="text-sm text-muted-foreground">{d.it.unit}</span>
							</div>
							{#if shop.features.wholesale && sellsWholesale(d.it)}
								<div class="flex rounded-md border p-0.5 text-sm" role="group">
									{#each ['retail', 'wholesale'] as const as t (t)}
										<button
											type="button"
											class="rounded px-3 py-1.5 {d.tier === t
												? 'bg-primary text-primary-foreground'
												: 'text-muted-foreground'}"
											aria-pressed={d.tier === t}
											onclick={() => (d.line.tier = t)}
											>{t === 'retail' ? m.quick_retail() : m.quick_wholesale()}</button
										>
									{/each}
								</div>
							{/if}
						</div>
						<div class="flex items-center justify-between gap-2 text-sm">
							{#if d.tier === 'retail'}
								<label class="flex items-center gap-2">
									<span class="text-muted-foreground">{m.quick_discount_label()}</span>
									<Input
										type="text"
										inputmode="decimal"
										class="h-10 w-28"
										placeholder={shown(d.it.price ?? 0)}
										aria-invalid={d.problem ? true : undefined}
										bind:value={d.line.price}
									/>
								</label>
							{:else}
								<span class="text-muted-foreground">{formatETB(d.unitPrice)}</span>
							{/if}
							<span class="font-medium">{formatETB(d.amounts.gross)}</span>
						</div>
						{#if d.problem}
							<p class="text-sm text-destructive" role="alert">{d.problem}</p>
						{:else if d.off}
							<p class="text-sm text-amber-700">
								{m.quick_discount_off({
									amount: formatETB(d.off.amount),
									percent: d.off.percent,
									list: formatETB(d.it.price ?? 0)
								})}
								{#if d.lowest !== null}· {m.quick_discount_lowest({
										price: formatETB(d.lowest)
									})}{/if}
							</p>
						{:else if d.short !== null}
							<p class="text-sm text-amber-700">{m.quick_over({ count: shown(d.short) })}</p>
						{/if}
					</li>
				{/each}
			</ul>

			<div class="flex items-center justify-between text-lg font-semibold">
				<span
					>{m.quick_total()}
					{#if taxed}<span class="text-xs font-normal text-muted-foreground"
							>({m.quick_incl_tax()})</span
						>{/if}</span
				>
				<span>{formatETB(gross)}</span>
			</div>

			<fieldset class="flex min-w-0 flex-col gap-2">
				<legend class="mb-1 text-sm font-medium">{m.quick_pay()}</legend>
				<div class="grid grid-cols-2 gap-2">
					{#each ['cash', 'transfer'] as const as p (p)}
						<Button
							variant={pay === p ? 'default' : 'outline'}
							class="h-12"
							aria-pressed={pay === p}
							onclick={() => (pay = p)}>{p === 'cash' ? m.quick_cash() : m.quick_transfer()}</Button
						>
					{/each}
				</div>
				{#if pay === 'transfer'}
					<div class="flex min-w-0 flex-col gap-2 rounded-lg border p-3">
						<span class="text-sm">{m.quick_account()}</span>
						{#if !shop.accounts.length}
							<p class="text-sm text-muted-foreground">{m.quick_no_accounts()}</p>
						{/if}
						<div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label={m.quick_account()}>
							{#each shop.accounts as a (a.value)}
								<button
									type="button"
									role="radio"
									aria-checked={bank === a.value}
									class="flex flex-col items-center gap-1 rounded-lg border p-2 text-center {bank ===
									a.value
										? 'border-primary bg-primary/10 ring-2 ring-primary'
										: ''}"
									onclick={() => (bank = a.value)}
								>
									{#if a.logo}
										<img src={a.logo} alt="" class="h-16 w-full object-contain" />
									{/if}
									<span class="text-sm font-semibold">{a.name}</span>
									{#if a.holder}<span class="text-xs text-muted-foreground">{a.holder}</span>{/if}
									<span class="font-mono text-sm tracking-wide">{a.number}</span>
								</button>
							{/each}
						</div>
						<QuickReceipt bind:file={screenshot} />
					</div>
				{/if}
			</fieldset>

			{#if stuck?.problem}
				<p class="text-sm text-destructive" role="alert">{stuck.problem}</p>
			{:else if refused}
				<div
					class="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm"
					role="alert"
				>
					<p class="font-medium text-destructive">{m.quick_refused_title()}</p>
					<p>{refused}</p>
				</div>
			{/if}
			<Button class="h-14 text-base" disabled={Boolean(stuck) || busy} onclick={sell}>
				{m.quick_sell({ total: formatETB(gross) })}
			</Button>
		{/if}
	</Sheet.Content>
</Sheet.Root>

<Dialog.Root bind:open={scanning}>
	<Dialog.Content class="max-w-md">
		<Dialog.Header>
			<Dialog.Title>{m.quick_scan_title()}</Dialog.Title>
		</Dialog.Header>
		{#if scanning}
			{#if scanProblem}
				<p class="text-sm text-destructive" role="alert">{scanProblem}</p>
			{:else}
				<Scanner
					onCode={(c) => {
						scanning = false;
						code(c);
					}}
					onProblem={(t) => (scanProblem = t)}
				/>
			{/if}
		{/if}
	</Dialog.Content>
</Dialog.Root>
