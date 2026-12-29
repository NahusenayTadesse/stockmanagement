<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import Plus from '@lucide/svelte/icons/plus';
	import Search from '@lucide/svelte/icons/search';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { Input } from '@nahu/admin-kit/components/ui/input/index.js';
	import * as Sheet from '@nahu/admin-kit/components/ui/sheet/index.js';
	import { formatETB } from '@nahu/admin-kit/global';
	import { findItems, leftOf, margin, sellsWholesale, type QuickItem } from '$lib/quick';
	import PhotoPick from './PhotoPick.svelte';
	import { photoUrl, uploadItemPhoto } from './photo';
	import { errorText, nameOf, shown, toNum } from './ui';
	import type { QuickStore } from './store.svelte';
	import { m } from '$lib/paraglide/messages.js';

	let { store, onSell }: { store: QuickStore; onSell: () => void } = $props();

	const shop = $derived(store.state);
	let search = $state('');
	/** The item being worked on, or 'new' for a new one. */
	let open = $state<QuickItem | 'new' | null>(null);
	let mode = $state<'count' | 'add' | 'price'>('count');
	let problem = $state('');
	let busy = $state(false);
	/** A new item just saved: offered to sell at once, or to add another. */
	let added = $state<{ id: number; name: string } | null>(null);

	// What is typed, as typed.
	let count = $state('');
	let came = $state('');
	let cost = $state('');
	let price = $state('');
	let wholesale = $state('');
	let wholesaleMin = $state('');
	let name = $state('');
	let code = $state('');
	let uomId = $state('');
	let barcode = $state('');
	let nameInput = $state<HTMLInputElement | null>(null);
	/** A new item's photo, sent once the item exists; and a note if it did not go. */
	let photo = $state<File | null>(null);
	let photoNote = $state('');

	const items = $derived(findItems(shop.items, search));
	const real = $derived(open && open !== 'new' ? open : null);
	/** Whoever may change an item may open it; the rest only look. */
	const editable = $derived(shop.can.stock || shop.can.items);
	/** The less usual things sit behind "More options", and only for a business that uses them. */
	const hasMore = $derived(
		shop.units.length > 1 || shop.features.wholesale || shop.features.barcodes
	);
	const made = $derived(real && shop.can.profit ? margin(real) : null);
	/** Once any item has a photo, every row keeps a picture slot, so the names stay in line. */
	const anyImages = $derived(shop.items.some((i) => i.image));

	function show(next: QuickItem | 'new') {
		open = next;
		problem = '';
		added = null;
		came = '';
		photo = null;
		photoNote = '';
		if (next === 'new') {
			name = '';
			code = '';
			price = '';
			cost = '';
			wholesale = '';
			wholesaleMin = '';
			count = '';
			barcode = '';
			// Pieces unless the business keeps another unit first: most things are counted in them.
			uomId = String((shop.units.find((u) => u.name === 'pcs') ?? shop.units[0])?.value ?? '');
		} else {
			mode = shop.can.stock ? 'count' : 'price';
			count = next.onHand === null ? '' : shown(next.onHand);
			price = next.price === null ? '' : shown(next.price);
			// What the last of it cost, to start the next lot from.
			cost = next.cost === null ? '' : shown(next.cost);
			wholesale = next.wholesale === null ? '' : shown(next.wholesale);
			wholesaleMin = next.wholesale === null ? '' : String(next.wholesaleMin);
		}
	}

	// Asked for from the Sell tab's "Add your first item": open the form as this tab appears.
	$effect(() => {
		if (store.openNewItem && shop.can.items) {
			store.openNewItem = false;
			show('new');
		}
	});

	// The keyboard comes up on the name, so adding an item starts with typing it.
	$effect(() => {
		if (open === 'new' && !added && nameInput) {
			const field = nameInput;
			const timer = setTimeout(() => field.focus(), 300);
			return () => clearTimeout(timer);
		}
	});

	async function save(body: Record<string, unknown>) {
		busy = true;
		problem = '';
		try {
			const done = await store.manage(body);
			if (done.error) {
				problem = errorText(done.error);
				return;
			}
			if (body.kind === 'item' && done.id) {
				if (photo) {
					const up = await uploadItemPhoto(done.id, photo);
					if ('error' in up) photoNote = m.quick_photo_failed();
					else await store.refresh();
				}
				added = { id: done.id, name: String(body.name) };
				return;
			}
			open = null;
		} finally {
			busy = false;
		}
	}

	const optional = (text: string) => (text.trim() === '' ? null : toNum(text));

	function submit() {
		const locationId = shop.locationId!;
		if (open === 'new') {
			return save({
				kind: 'item',
				locationId,
				name: name.trim(),
				uomId: uomId ? Number(uomId) : null,
				price: toNum(price),
				wholesale: shop.features.wholesale ? optional(wholesale) : null,
				wholesaleMin: shop.features.wholesale && wholesale.trim() ? toNum(wholesaleMin) || 1 : null,
				cost: optional(cost),
				count: count.trim() === '' ? 0 : toNum(count),
				barcode: barcode.trim(),
				code: code.trim()
			});
		}
		if (!real) return;
		if (mode === 'count') {
			return save({ kind: 'count', locationId, itemId: real.id, count: toNum(count) });
		}
		if (mode === 'add') {
			return save({
				kind: 'add',
				locationId,
				itemId: real.id,
				quantity: toNum(came),
				cost: optional(cost)
			});
		}
		return save({
			kind: 'price',
			itemId: real.id,
			price: toNum(price),
			wholesale: shop.features.wholesale ? optional(wholesale) : null,
			wholesaleMin: shop.features.wholesale && wholesale.trim() ? toNum(wholesaleMin) || 1 : null,
			// Only a buying price that was typed over the one on file is sent.
			cost:
				real.onHand !== null && cost.trim() !== '' && toNum(cost) !== real.cost ? toNum(cost) : null
		});
	}

	/** A photo chosen for an item that already exists goes straight to it. */
	async function changePhoto(file: File) {
		if (!real) return;
		busy = true;
		problem = '';
		try {
			const up = await uploadItemPhoto(real.id, file);
			if ('error' in up) problem = errorText(up.error);
			else await store.refresh();
		} finally {
			busy = false;
		}
	}

	function sellIt() {
		if (!added) return;
		store.sellItemId = added.id;
		open = null;
		added = null;
		onSell();
	}
</script>

<div class="flex flex-col gap-3">
	{#if shop.can.items}
		<!-- Always labelled and full width on a phone; on a desktop it stays large, never a small icon. -->
		<Button
			class="h-14 w-full text-base shadow-sm sm:h-12 sm:w-auto sm:self-start sm:px-6"
			onclick={() => show('new')}
		>
			<Plus class="size-5" />
			{m.quick_add_item()}
		</Button>
	{/if}

	<div class="relative">
		<Search
			class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
		/>
		<Input
			type="search"
			class="h-11 pl-9"
			placeholder={m.quick_search()}
			aria-label={m.quick_search()}
			bind:value={search}
		/>
	</div>

	{#if !shop.items.length}
		<p class="rounded-lg border border-dashed p-6 text-center text-muted-foreground">
			{m.quick_empty()}
		</p>
	{:else if !items.length}
		<p class="p-6 text-center text-muted-foreground">{m.quick_no_match()}</p>
	{/if}

	<ul class="flex flex-col gap-2 pb-6">
		{#each items as it (it.id)}
			{@const left = leftOf(it, store.waiting)}
			<li>
				<button
					type="button"
					class="flex w-full items-center justify-between gap-3 rounded-lg border bg-card p-3 text-left disabled:cursor-default"
					disabled={!editable}
					onclick={() => show(it)}
				>
					{#if anyImages}
						<span
							class="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-lg font-semibold text-muted-foreground"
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
					{/if}
					<span class="flex min-w-0 flex-1 flex-col">
						<span class="truncate font-medium">{nameOf(it)}</span>
						<span class="text-sm text-muted-foreground">
							{#if !it.sku.startsWith('ITM-')}<span class="font-mono">{it.sku}</span> ·{/if}
							{it.price === null ? m.quick_no_price() : formatETB(it.price)}
							{#if sellsWholesale(it)}· {formatETB(it.wholesale ?? 0)} / {it.wholesaleMin}+{/if}
						</span>
					</span>
					{#if left !== null}
						<span class="shrink-0 text-right">
							<span class="block text-lg font-semibold {left <= 0 ? 'text-destructive' : ''}"
								>{shown(left)}</span
							>
							<span class="text-xs text-muted-foreground">{it.unit}</span>
						</span>
					{/if}
				</button>
			</li>
		{/each}
	</ul>
</div>

<Sheet.Root open={open !== null} onOpenChange={(o) => !o && ((open = null), (added = null))}>
	<Sheet.Content
		side="bottom"
		class="mx-auto max-h-[92dvh] w-full gap-3 overflow-y-auto rounded-t-2xl p-4 sm:max-w-lg"
	>
		<Sheet.Header class="p-0">
			<Sheet.Title>{open === 'new' ? m.quick_add_item() : real ? nameOf(real) : ''}</Sheet.Title>
			<Sheet.Description class="sr-only">{m.quick_tab_stock()}</Sheet.Description>
		</Sheet.Header>

		{#if added}
			<div class="flex flex-col items-center gap-3 py-4 text-center">
				<div
					class="flex size-14 items-center justify-center rounded-full bg-green-100 text-green-700"
				>
					<Check class="size-8" />
				</div>
				<p class="text-lg font-semibold">{m.quick_item_ready({ name: added.name })}</p>
				{#if photoNote}<p class="text-sm text-amber-700" role="status">{photoNote}</p>{/if}
				<Button class="h-14 w-full text-base" onclick={sellIt}>{m.quick_sell_it()}</Button>
				<Button variant="outline" class="h-12 w-full" onclick={() => show('new')}
					>{m.quick_add_another()}</Button
				>
			</div>
		{:else}
			<form
				class="flex flex-col gap-3"
				onsubmit={(e) => {
					e.preventDefault();
					void submit();
				}}
			>
				{#if real}
					<div class="grid grid-cols-3 gap-1 rounded-lg border p-1 text-sm" role="group">
						{#each [['count', m.quick_set_count(), shop.can.stock], ['add', m.quick_add_stock(), shop.can.stock], ['price', m.quick_change_price(), shop.can.items]] as [id, label, allowed] (id)}
							{#if allowed}
								<button
									type="button"
									class="rounded-md px-2 py-2.5 {mode === id
										? 'bg-primary text-primary-foreground'
										: 'text-muted-foreground'}"
									aria-pressed={mode === id}
									onclick={() => (mode = id as typeof mode)}>{label}</button
								>
							{/if}
						{/each}
					</div>
					{#if shop.can.items}
						<PhotoPick compact stored={real.image} onChosen={changePhoto} />
					{/if}
					{#if made}
						<p class="rounded-md bg-green-50 px-3 py-2 text-sm text-green-900">
							{m.quick_margin({
								cost: formatETB(real!.cost ?? 0),
								profit: formatETB(made.each),
								percent: made.percent
							})}
						</p>
					{/if}
				{/if}

				{#if open === 'new'}
					<label class="flex flex-col gap-1 text-sm">
						<span>{m.quick_name()}</span>
						<Input
							class="h-12 text-base"
							bind:ref={nameInput}
							bind:value={name}
							required
							minlength={2}
							maxlength={160}
							autocomplete="off"
						/>
					</label>
					<label class="flex flex-col gap-1 text-sm">
						<span>{m.quick_code()}</span>
						<Input
							class="h-12 text-base"
							bind:value={code}
							maxlength={40}
							autocomplete="off"
							placeholder={m.quick_code_hint()}
						/>
					</label>
					<div class="grid grid-cols-2 gap-3">
						<label class="flex flex-col gap-1 text-sm">
							<span>{m.quick_buy_price()}</span>
							<Input class="h-12 text-base" inputmode="decimal" bind:value={cost} />
							<span class="text-xs text-muted-foreground">{m.quick_buy_price_hint()}</span>
						</label>
						<label class="flex flex-col gap-1 text-sm">
							<span>{m.quick_sell_price()}</span>
							<Input class="h-12 text-base" inputmode="decimal" bind:value={price} required />
							<span class="text-xs text-muted-foreground">{m.quick_sell_price_hint()}</span>
						</label>
					</div>
					<label class="flex flex-col gap-1 text-sm">
						<span>{m.quick_count_new()}</span>
						<Input class="h-12 text-base" inputmode="decimal" bind:value={count} placeholder="0" />
						<span class="text-xs text-muted-foreground">
							{cost.trim() && !count.trim() ? m.quick_cost_needs_count() : m.quick_count_new_hint()}
						</span>
					</label>

					<PhotoPick bind:file={photo} />

					{#if hasMore}
						<details class="group rounded-lg border">
							<summary
								class="flex cursor-pointer list-none items-center justify-between px-3 py-3 text-sm font-medium"
							>
								{m.quick_more()}
								<ChevronDown class="size-4 transition-transform group-open:rotate-180" />
							</summary>
							<div class="flex flex-col gap-3 border-t p-3">
								{#if shop.units.length > 1}
									<label class="flex flex-col gap-1 text-sm">
										<span>{m.quick_unit()}</span>
										<select
											class="h-11 rounded-md border border-input bg-background px-3"
											bind:value={uomId}
										>
											{#each shop.units as u (u.value)}
												<option value={String(u.value)}>{u.name}</option>
											{/each}
										</select>
									</label>
								{/if}
								{#if shop.features.wholesale}
									<div class="grid grid-cols-2 gap-3">
										<label class="flex flex-col gap-1 text-sm">
											<span>{m.quick_wholesale_price()}</span>
											<Input class="h-11" inputmode="decimal" bind:value={wholesale} />
										</label>
										<label class="flex flex-col gap-1 text-sm">
											<span>{m.quick_wholesale_min()}</span>
											<Input class="h-11" inputmode="numeric" bind:value={wholesaleMin} />
										</label>
									</div>
								{/if}
								{#if shop.features.barcodes}
									<label class="flex flex-col gap-1 text-sm">
										<span>{m.quick_barcode()}</span>
										<Input class="h-11" bind:value={barcode} maxlength={64} />
									</label>
								{/if}
							</div>
						</details>
					{/if}
				{:else if mode === 'count'}
					<label class="flex flex-col gap-1 text-sm">
						<span>{m.quick_count()}</span>
						<Input class="h-12 text-lg" inputmode="decimal" bind:value={count} required />
						<span class="text-muted-foreground">{m.quick_count_help()}</span>
					</label>
				{:else if mode === 'add'}
					<label class="flex flex-col gap-1 text-sm">
						<span>{m.quick_how_many()}</span>
						<Input class="h-12 text-lg" inputmode="decimal" bind:value={came} required />
					</label>
					{#if shop.can.profit}
						<label class="flex flex-col gap-1 text-sm">
							<span>{m.quick_cost()}</span>
							<Input class="h-11" inputmode="decimal" bind:value={cost} />
						</label>
					{/if}
				{:else}
					<label class="flex flex-col gap-1 text-sm">
						<span>{m.quick_sell_price()}</span>
						<Input class="h-12 text-lg" inputmode="decimal" bind:value={price} required />
					</label>
					{#if shop.can.profit && real && real.onHand !== null}
						<label class="flex flex-col gap-1 text-sm">
							<span>{m.quick_buy_price()}</span>
							<Input class="h-11" inputmode="decimal" bind:value={cost} />
							<span class="text-xs text-muted-foreground">{m.quick_buy_price_edit_hint()}</span>
						</label>
					{/if}
					{#if shop.features.wholesale}
						<div class="grid grid-cols-2 gap-3">
							<label class="flex flex-col gap-1 text-sm">
								<span>{m.quick_wholesale_price()}</span>
								<Input class="h-11" inputmode="decimal" bind:value={wholesale} />
							</label>
							<label class="flex flex-col gap-1 text-sm">
								<span>{m.quick_wholesale_min()}</span>
								<Input class="h-11" inputmode="numeric" bind:value={wholesaleMin} />
							</label>
						</div>
					{/if}
				{/if}

				{#if problem}<p class="text-sm text-destructive" role="alert">{problem}</p>{/if}
				<Button type="submit" class="h-12 text-base" disabled={busy}>{m.quick_save()}</Button>
			</form>
		{/if}
	</Sheet.Content>
</Sheet.Root>
