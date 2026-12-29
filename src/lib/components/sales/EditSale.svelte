<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Plus from '@lucide/svelte/icons/plus';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import { toast } from 'svelte-sonner';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { Input } from '@nahu/admin-kit/components/ui/input/index.js';
	import { Label } from '@nahu/admin-kit/components/ui/label/index.js';
	import * as Dialog from '@nahu/admin-kit/components/ui/dialog/index.js';
	import ImagePicker from '@nahu/admin-kit/formComponents/ImagePicker.svelte';
	import { formatETB } from '@nahu/admin-kit/global';
	import { cents } from '$lib/money';
	import { checkDiscount, lowestPrice } from '$lib/quick';
	import { shown, toNum } from '$lib/quick/ui';
	import type { SaleEditInput } from '$lib/schemas/saleEdit';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * Corrects a sale already made: its items, quantities, prices, customer, payment, note and
	 * date. The old sale is taken back and a corrected one recorded in its place by the server;
	 * this is only the form. Asks why first, and keeps the reason with the audit trail.
	 *
	 * `endpoint` is the route that opens and saves it: the sales list's, or the Quick store's for
	 * a seller who has no way into the sales pages.
	 */
	let {
		saleId,
		endpoint = '/dashboard/sales/edit',
		label = m.sale_edit(),
		size = 'sm',
		icon = false,
		onsaved
	}: {
		saleId: number;
		endpoint?: string;
		label?: string;
		size?: 'sm' | 'default';
		/** Only the pencil, for a crowded row. */
		icon?: boolean;
		onsaved?: () => unknown;
	} = $props();

	type Choice = {
		value: number;
		name: string;
		image?: string;
		description: string;
		units: { value: number; name: string }[];
		baseUomId: number;
	};
	type Loaded = {
		sale: {
			id: number;
			number: string | null;
			date: string;
			customerId: number | null;
			note: string;
			lines: { itemId: number; uomId: number; quantity: number; unitPrice: number }[];
			methodId: number | null;
			paid: number;
			paidInFull: boolean;
			reference: string;
			gross: number;
		};
		items: Choice[];
		methods: { value: number; name: string }[];
		customers: { value: number; name: string }[] | null;
		listPrices: Record<string, number>;
		costs: Record<string, number>;
		minProfitPercent: number | null;
	};
	type Line = {
		key: number;
		itemId: number | undefined;
		uomId: number;
		quantity: string;
		price: string;
	};

	let open = $state(false);
	let loading = $state(false);
	let busy = $state(false);
	let problem = $state('');
	let loaded = $state<Loaded>();
	let lines = $state<Line[]>([]);
	let date = $state('');
	let customerId = $state<number>(0);
	let methodId = $state<number | undefined>();
	let paidInFull = $state(true);
	let paid = $state('');
	let reference = $state('');
	let note = $state('');
	let reason = $state('');
	let nextKey = 1;

	async function show() {
		open = true;
		loading = true;
		problem = '';
		loaded = undefined;
		reason = '';
		try {
			const res = await fetch(`${endpoint}?saleId=${saleId}`, {
				headers: { accept: 'application/json' }
			});
			const reply = (await res.json().catch(() => null)) as
				({ ok: true } & Loaded) | { ok: false; error?: string } | null;
			if (!reply || !reply.ok) {
				problem = (reply && !reply.ok && reply.error) || m.sale_edit_load_failed();
				return;
			}
			loaded = reply;
			const s = reply.sale;
			date = s.date;
			customerId = s.customerId ?? 0;
			methodId = s.methodId ?? reply.methods[0]?.value;
			paidInFull = s.paidInFull;
			paid = shown(s.paid);
			reference = s.reference;
			note = s.note;
			lines = s.lines.map((l) => ({
				key: nextKey++,
				itemId: l.itemId,
				uomId: l.uomId,
				quantity: shown(l.quantity),
				price: shown(l.unitPrice)
			}));
		} catch {
			problem = m.sale_edit_load_failed();
		} finally {
			loading = false;
		}
	}

	const choice = (id: number | undefined) => loaded?.items.find((i) => i.value === id);
	const listOf = (l: Line) =>
		l.itemId ? (loaded?.listPrices[`${l.itemId}:${l.uomId}`] ?? null) : null;

	function pick(l: Line, id: number) {
		const it = choice(id);
		if (!it) return;
		l.itemId = id;
		l.uomId = it.baseUomId;
		const list = loaded?.listPrices[`${id}:${it.baseUomId}`];
		if (list !== undefined) l.price = shown(list);
	}
	function pickUnit(l: Line, uomId: number) {
		l.uomId = uomId;
		const list = loaded?.listPrices[`${l.itemId}:${uomId}`];
		if (list !== undefined) l.price = shown(list);
	}

	/** What each line says about itself: how far under the list price, and whether it may go so low. */
	const rows = $derived(
		lines.map((l) => {
			const qty = toNum(l.quantity);
			const price = toNum(l.price);
			const list = listOf(l);
			const cost = l.itemId ? (loaded?.costs[l.itemId] ?? null) : null;
			const minProfit = loaded?.minProfitPercent ?? null;
			const check = Number.isFinite(price) ? checkDiscount(price, list, cost, minProfit) : null;
			return {
				l,
				qty,
				price,
				list,
				lowest: lowestPrice(cost, minProfit),
				off:
					list !== null && Number.isFinite(price) && price >= 0 && price < list
						? Math.round(((list - price) / list) * 1000) / 10
						: null,
				problem:
					check && !check.ok
						? check.reason === 'below_cost'
							? m.quick_discount_below_cost({
									price: formatETB(price),
									cost: formatETB(check.cost),
									lowest: formatETB(check.lowest)
								})
							: m.quick_discount_thin({
									percent: minProfit ?? 0,
									price: formatETB(price),
									lowest: formatETB(check.lowest)
								})
						: null
			};
		})
	);
	const subtotal = $derived(
		cents(rows.reduce((s, r) => s + (r.qty > 0 && r.price >= 0 ? r.qty * r.price : 0), 0))
	);
	const stuck = $derived(
		rows.find((r) => r.problem)?.problem ??
			(!lines.length || rows.some((r) => !r.l.itemId || !(r.qty > 0) || !(r.price >= 0))
				? m.sale_edit_no_lines()
				: reason.trim().length < 3
					? m.sale_edit_need_reason()
					: null)
	);

	async function save() {
		if (!loaded || stuck || busy) return;
		busy = true;
		problem = '';
		const body: SaleEditInput = {
			saleId,
			reason: reason.trim(),
			date,
			customerId: customerId || null,
			lines: rows.map((r) => ({
				itemId: r.l.itemId!,
				uomId: r.l.uomId,
				quantity: r.qty,
				unitPrice: r.price
			})),
			methodId: methodId ?? null,
			paidInFull,
			paid: paidInFull ? 0 : toNum(paid) || 0,
			reference,
			note
		};
		try {
			const res = await fetch(endpoint, {
				method: 'POST',
				headers: { 'content-type': 'application/json', accept: 'application/json' },
				body: JSON.stringify(body)
			});
			const reply = (await res.json().catch(() => null)) as {
				ok?: boolean;
				error?: string;
				number?: string;
			} | null;
			if (!res.ok || !reply?.ok) {
				problem = reply?.error ?? m.sale_edit_failed();
				return;
			}
			open = false;
			toast.success(m.sale_edit_saved({ number: reply.number ?? '' }));
			await onsaved?.();
			await invalidateAll();
		} catch {
			problem = m.sale_edit_failed();
		} finally {
			busy = false;
		}
	}
</script>

<Button
	variant={icon ? 'ghost' : 'outline'}
	size={icon ? 'icon' : size}
	class={icon ? 'size-10' : ''}
	aria-label={label}
	onclick={(e) => {
		e.stopPropagation();
		void show();
	}}
	><Pencil />{#if !icon}&nbsp;{label}{/if}</Button
>

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[92dvh] max-w-2xl overflow-y-auto">
		<Dialog.Header>
			<Dialog.Title>
				{m.sale_edit_title()}{#if loaded?.sale.number}&nbsp;· {loaded.sale.number}{/if}
			</Dialog.Title>
			<Dialog.Description>{m.sale_edit_help()}</Dialog.Description>
		</Dialog.Header>

		{#if loading}
			<p class="py-6 text-center text-muted-foreground">{m.sale_edit_loading()}</p>
		{:else if !loaded}
			<p class="text-sm text-destructive" role="alert">{problem || m.sale_edit_cannot()}</p>
		{:else}
			<form
				class="flex flex-col gap-4"
				onsubmit={(e) => {
					e.preventDefault();
					void save();
				}}
			>
				<div class="grid gap-3 sm:grid-cols-2">
					<div class="flex flex-col gap-1">
						<Label for="edit-date">{m.sale_edit_date()}</Label>
						<Input id="edit-date" type="date" class="h-11" bind:value={date} />
					</div>
					{#if loaded.customers}
						<div class="flex flex-col gap-1">
							<Label for="edit-customer">{m.sale_edit_customer()}</Label>
							<ImagePicker
								id="edit-customer"
								name="customer"
								label={m.sale_edit_customer()}
								items={[{ value: 0, name: m.sales_pos_walk_in() }, ...loaded.customers]}
								bind:value={() => customerId, (v) => (customerId = Number(v) || 0)}
							/>
						</div>
					{/if}
				</div>

				<ul class="flex flex-col gap-3">
					{#each rows as r, i (r.l.key)}
						{@const it = choice(r.l.itemId)}
						<li class="flex flex-col gap-2 rounded-lg border p-3">
							<div class="flex items-end gap-2">
								<div class="flex min-w-0 flex-1 flex-col gap-1">
									<Label for="edit-item-{r.l.key}">{m.sale_edit_item()}</Label>
									<ImagePicker
										id="edit-item-{r.l.key}"
										name="item-{r.l.key}"
										label={m.sale_edit_item()}
										items={loaded.items}
										bind:value={() => r.l.itemId, (v) => v && pick(r.l, Number(v))}
									/>
								</div>
								<Button
									type="button"
									variant="ghost"
									size="icon"
									class="size-10 shrink-0"
									aria-label={m.sale_edit_remove_line()}
									disabled={lines.length === 1}
									onclick={() => lines.splice(i, 1)}><Trash2 /></Button
								>
							</div>
							<div class="grid grid-cols-3 gap-2">
								<div class="flex flex-col gap-1">
									<Label for="edit-qty-{r.l.key}">{m.sale_edit_qty()}</Label>
									<Input
										id="edit-qty-{r.l.key}"
										type="text"
										inputmode="decimal"
										class="h-11"
										bind:value={r.l.quantity}
									/>
								</div>
								<div class="flex flex-col gap-1">
									<Label for="edit-unit-{r.l.key}">{m.sale_edit_unit()}</Label>
									{#if it && it.units.length > 1}
										<ImagePicker
											id="edit-unit-{r.l.key}"
											name="unit-{r.l.key}"
											label={m.sale_edit_unit()}
											required
											items={it.units}
											bind:value={() => r.l.uomId, (v) => v && pickUnit(r.l, Number(v))}
										/>
									{:else}
										<Input
											id="edit-unit-{r.l.key}"
											class="h-11"
											value={it?.units[0]?.name ?? ''}
											readonly
											tabindex={-1}
										/>
									{/if}
								</div>
								<div class="flex flex-col gap-1">
									<Label for="edit-price-{r.l.key}">{m.sale_edit_price()}</Label>
									<Input
										id="edit-price-{r.l.key}"
										type="text"
										inputmode="decimal"
										class="h-11"
										aria-invalid={r.problem ? true : undefined}
										bind:value={r.l.price}
									/>
								</div>
							</div>
							{#if r.problem}
								<p class="text-sm text-destructive" role="alert">{r.problem}</p>
							{:else if r.off !== null && r.list !== null}
								<p class="text-sm text-amber-700">
									{m.sale_edit_off({ percent: r.off, list: formatETB(r.list) })}
									{#if r.lowest !== null}· {m.sale_edit_lowest({ price: formatETB(r.lowest) })}{/if}
								</p>
							{/if}
						</li>
					{/each}
				</ul>
				<div class="flex items-center justify-between gap-2">
					<Button
						type="button"
						variant="outline"
						onclick={() =>
							lines.push({ key: nextKey++, itemId: undefined, uomId: 0, quantity: '1', price: '' })}
						><Plus /> {m.sale_edit_add_item()}</Button
					>
					<span class="text-sm">
						{m.sale_edit_subtotal()}: <span class="font-semibold">{formatETB(subtotal)}</span>
					</span>
				</div>

				<div class="grid gap-3 rounded-lg border p-3 sm:grid-cols-2">
					{#if loaded.methods.length}
						<div class="flex flex-col gap-1">
							<Label for="edit-method">{m.sale_edit_method()}</Label>
							<ImagePicker
								id="edit-method"
								name="method"
								label={m.sale_edit_method()}
								required
								items={loaded.methods}
								bind:value={() => methodId, (v) => v && (methodId = Number(v))}
							/>
						</div>
					{/if}
					<div class="flex flex-col gap-1">
						<Label for="edit-reference">{m.sale_edit_reference()}</Label>
						<Input id="edit-reference" class="h-11" bind:value={reference} maxlength={120} />
					</div>
					<label class="flex items-center gap-2 text-sm sm:col-span-2">
						<input type="checkbox" class="size-5" bind:checked={paidInFull} />
						{m.sale_edit_full()}
					</label>
					{#if !paidInFull}
						<div class="flex flex-col gap-1 sm:col-span-2">
							<Label for="edit-paid">{m.sale_edit_paid()}</Label>
							<Input
								id="edit-paid"
								type="text"
								inputmode="decimal"
								class="h-11 sm:max-w-48"
								bind:value={paid}
							/>
							<p class="text-xs text-muted-foreground">{m.sale_edit_credit_hint()}</p>
						</div>
					{/if}
				</div>

				<div class="flex flex-col gap-1">
					<Label for="edit-note">{m.sale_edit_note()}</Label>
					<Input id="edit-note" class="h-11" bind:value={note} maxlength={255} />
				</div>
				<div class="flex flex-col gap-1">
					<Label for="edit-why">{m.sale_edit_why()}</Label>
					<Input
						id="edit-why"
						class="h-11"
						bind:value={reason}
						maxlength={150}
						autocomplete="off"
						required
						minlength={3}
					/>
				</div>

				{#if problem}
					<div
						class="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm"
						role="alert"
					>
						<p>{problem}</p>
					</div>
				{:else if stuck}
					<p class="text-sm text-muted-foreground">{stuck}</p>
				{/if}
				<Dialog.Footer>
					<Button type="submit" class="h-12 w-full sm:w-auto" disabled={Boolean(stuck) || busy}>
						{busy ? m.sale_edit_saving() : m.sale_edit_save()}
					</Button>
				</Dialog.Footer>
			</form>
		{/if}
	</Dialog.Content>
</Dialog.Root>
