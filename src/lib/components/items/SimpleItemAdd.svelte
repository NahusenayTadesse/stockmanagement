<script lang="ts">
	import { untrack } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import Check from '@lucide/svelte/icons/check';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { Input } from '@nahu/admin-kit/components/ui/input/index.js';
	import * as Dialog from '@nahu/admin-kit/components/ui/dialog/index.js';
	import { useKit } from '@nahu/admin-kit/context';
	import PhotoPick from '$lib/quick/PhotoPick.svelte';
	import { uploadItemPhoto } from '$lib/quick/photo';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * Adding an item the short way, for a small shop: a name, what it cost, what it sells for and how
	 * many there are. The rest (unit, wholesale price, barcode) sits behind "More options", and only
	 * for a business that uses it. The same as the Quick store's, and the item is an ordinary one.
	 */
	let {
		open = $bindable(false),
		units,
		places,
		defaultUnit = undefined
	}: {
		open?: boolean;
		units: { value: number; name: string }[];
		/** The unit most of the business's items are counted in (pieces, to begin with). */
		defaultUnit?: number;
		places: { value: number; name: string }[];
	} = $props();

	const kit = useKit();
	const wholesaleOn = $derived(kit.has('wholesale'));
	const barcodesOn = $derived(kit.has('barcodes'));
	const hasMore = $derived(units.length > 1 || wholesaleOn || barcodesOn);

	let name = $state('');
	let code = $state('');
	let cost = $state('');
	let price = $state('');
	let count = $state('');
	let uomId = $state('');
	let wholesale = $state('');
	let wholesaleMin = $state('');
	let barcode = $state('');
	let placeId = $state('');
	let problem = $state('');
	let busy = $state(false);
	let added = $state<string | null>(null);
	let photo = $state<File | null>(null);
	let photoNote = $state('');
	let nameInput = $state<HTMLInputElement | null>(null);

	const num = (text: string) => {
		const t = text.trim().replace(',', '.');
		return t === '' ? null : Number(t);
	};

	function reset() {
		name = code = cost = price = count = wholesale = wholesaleMin = barcode = problem = '';
		added = null;
		photo = null;
		photoNote = '';
		uomId = String(units.find((u) => u.value === defaultUnit)?.value ?? units[0]?.value ?? '');
		placeId = String(places[0]?.value ?? '');
	}

	// Fresh each time it opens, with the keyboard on the name.
	$effect(() => {
		if (!open) return;
		// Only when it opens: a reload of the list after saving must not wipe the "saved" message.
		untrack(reset);
		const timer = setTimeout(() => nameInput?.focus(), 300);
		return () => clearTimeout(timer);
	});

	async function save() {
		busy = true;
		problem = '';
		try {
			const res = await fetch('/dashboard/items/add', {
				method: 'POST',
				headers: { 'content-type': 'application/json', accept: 'application/json' },
				body: JSON.stringify({
					kind: 'item',
					locationId: Number(placeId),
					name: name.trim(),
					uomId: uomId ? Number(uomId) : null,
					price: num(price),
					wholesale: wholesaleOn ? num(wholesale) : null,
					wholesaleMin: wholesaleOn && wholesale.trim() ? (num(wholesaleMin) ?? 1) : null,
					cost: num(cost),
					count: num(count) ?? 0,
					barcode: barcode.trim(),
					code: code.trim()
				})
			});
			const reply = (await res.json().catch(() => null)) as {
				ok?: boolean;
				error?: string;
				id?: number;
			} | null;
			if (!res.ok || !reply?.ok) {
				problem = reply?.error ?? m.quick_try_again();
				return;
			}
			if (photo && reply.id) {
				const up = await uploadItemPhoto(reply.id, photo);
				if ('error' in up) photoNote = m.quick_photo_failed();
			}
			added = name.trim();
			await invalidateAll();
		} catch {
			problem = m.quick_needs_connection();
		} finally {
			busy = false;
		}
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Content class="max-w-md">
		<Dialog.Header>
			<Dialog.Title>{m.quick_add_item()}</Dialog.Title>
		</Dialog.Header>

		{#if added}
			<div class="flex flex-col items-center gap-3 py-2 text-center">
				<div
					class="flex size-14 items-center justify-center rounded-full bg-green-100 text-green-700"
				>
					<Check class="size-8" />
				</div>
				<p class="text-lg font-semibold">{m.quick_saved()}</p>
				<p class="text-muted-foreground">{added}</p>
				{#if photoNote}<p class="text-sm text-amber-700" role="status">{photoNote}</p>{/if}
				<Button class="h-12 w-full" onclick={reset}>{m.quick_add_another()}</Button>
				<Button variant="outline" class="h-11 w-full" onclick={() => (open = false)}
					>{m.quick_close()}</Button
				>
			</div>
		{:else}
			<form
				class="flex flex-col gap-3"
				onsubmit={(e) => {
					e.preventDefault();
					void save();
				}}
			>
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
				{#if places.length > 1}
					<label class="flex flex-col gap-1 text-sm">
						<span>{m.quick_place()}</span>
						<select
							class="h-11 rounded-md border border-input bg-background px-3"
							bind:value={placeId}
						>
							{#each places as p (p.value)}
								<option value={String(p.value)}>{p.name}</option>
							{/each}
						</select>
					</label>
				{/if}

				{#if hasMore}
					<details class="group rounded-lg border">
						<summary
							class="flex cursor-pointer list-none items-center justify-between px-3 py-3 text-sm font-medium"
						>
							{m.quick_more()}
							<ChevronDown class="size-4 transition-transform group-open:rotate-180" />
						</summary>
						<div class="flex flex-col gap-3 border-t p-3">
							{#if units.length > 1}
								<label class="flex flex-col gap-1 text-sm">
									<span>{m.quick_unit()}</span>
									<select
										class="h-11 rounded-md border border-input bg-background px-3"
										bind:value={uomId}
									>
										{#each units as u (u.value)}
											<option value={String(u.value)}>{u.name}</option>
										{/each}
									</select>
								</label>
							{/if}
							{#if wholesaleOn}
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
							{#if barcodesOn}
								<label class="flex flex-col gap-1 text-sm">
									<span>{m.quick_barcode()}</span>
									<Input class="h-11" bind:value={barcode} maxlength={64} />
								</label>
							{/if}
						</div>
					</details>
				{/if}

				{#if problem}<p class="text-sm text-destructive" role="alert">{problem}</p>{/if}
				<Button type="submit" class="h-12 text-base" disabled={busy}>{m.quick_save()}</Button>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>
