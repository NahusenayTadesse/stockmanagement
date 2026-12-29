<script lang="ts">
	import { resolve } from '$app/paths';
	import Paperclip from '@lucide/svelte/icons/paperclip';
	import Printer from '@lucide/svelte/icons/printer';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import { Input } from '@nahu/admin-kit/components/ui/input/index.js';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { formatETB } from '@nahu/admin-kit/global';
	import { fileUrl } from '@nahu/admin-kit/files';
	import { estimateProfit } from '$lib/quick';
	import { errorText, shown } from './ui';
	import type { QuickStore } from './store.svelte';
	import EditSale from '$lib/components/sales/EditSale.svelte';
	import { m } from '$lib/paraglide/messages.js';

	let { store }: { store: QuickStore } = $props();

	const shop = $derived(store.state);
	const time = (iso: string) =>
		new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	const day = (iso: string) => new Date(iso).toLocaleDateString();
	const today = new Date().toLocaleDateString();

	/** What was taken today at this place: the sales the server has, and those still waiting. */
	const todays = $derived(shop.sales.filter((s) => day(s.at) === today));
	const takenToday = $derived(
		todays.reduce((sum, s) => sum + s.paid, 0) + store.waiting.reduce((sum, s) => sum + s.total, 0)
	);
	/** What today made: sales with a buying price, and waiting ones worked out from the item's cost. */
	const waitingProfits = $derived(store.waiting.map((s) => estimateProfit(s.lines, shop.items)));
	const profitToday = $derived(
		todays.reduce((sum, s) => sum + (s.profit ?? 0), 0) +
			waitingProfits.reduce<number>((sum, p) => sum + (p ?? 0), 0)
	);
	/** The sale being taken back, why, and what went wrong. */
	let removing = $state<number | null>(null);
	let reason = $state('');
	let busy = $state(false);
	let problem = $state('');
	async function remove(id: number) {
		busy = true;
		problem = '';
		const done = await store.removeSale(id, reason);
		busy = false;
		if (done.error) problem = errorText(done.error);
		else removing = null;
	}
	const partial = $derived(
		todays.some((s) => s.profit === null) || waitingProfits.some((p) => p === null)
	);
</script>

<div class="flex flex-col gap-3 pb-6">
	<div class="grid gap-3 {shop.can.profit ? 'grid-cols-2' : ''}">
		<div class="rounded-lg border bg-card p-4">
			<p class="text-sm text-muted-foreground">{m.quick_takings()} · {m.quick_today()}</p>
			<p class="text-2xl font-semibold">{formatETB(takenToday)}</p>
		</div>
		{#if shop.can.profit}
			<div class="rounded-lg border bg-green-50 p-4">
				<p class="text-sm text-green-900">{m.quick_profit()} · {m.quick_today()}</p>
				<p class="text-2xl font-semibold text-green-900">{formatETB(profitToday)}</p>
			</div>
		{/if}
	</div>
	{#if shop.can.profit && partial}
		<p class="text-xs text-muted-foreground">{m.quick_profit_partial()}</p>
	{/if}

	{#if store.queue.length}
		<h2 class="mt-2 text-sm font-medium text-muted-foreground">{m.quick_sales_waiting()}</h2>
		<ul class="flex flex-col gap-2">
			{#each store.queue as s (s.id)}
				<li
					class="flex flex-col gap-1 rounded-lg border bg-card p-3 {s.error
						? 'border-destructive'
						: ''}"
				>
					<div class="flex items-center justify-between gap-2">
						<span class="text-sm text-muted-foreground">{time(s.at)}</span>
						<span class="font-medium">{formatETB(s.total)}</span>
					</div>
					<p class="text-sm">
						{s.lines.map((l) => `${l.name} × ${shown(l.quantity)}`).join(', ')}
					</p>
					{#if s.error}
						<p class="text-sm text-destructive" role="alert">
							{m.quick_sale_refused({ reason: s.error })}
						</p>
						<Button
							variant="outline"
							size="sm"
							class="self-start"
							onclick={() => store.discard(s.id)}>{m.quick_discard()}</Button
						>
					{:else if !store.syncing}
						<!-- Not sent yet: nothing is on the books, so it can simply be dropped. -->
						<Button
							variant="outline"
							size="sm"
							class="self-start"
							onclick={() => store.discard(s.id)}><Undo2 />{m.quick_undo_waiting()}</Button
						>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}

	{#if !shop.sales.length && !store.queue.length}
		<p class="p-6 text-center text-muted-foreground">{m.quick_no_sales()}</p>
	{/if}

	<ul class="flex flex-col gap-2">
		{#each shop.sales as s (s.id)}
			<li class="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-card p-3">
				<div class="flex min-w-0 flex-1 basis-40 flex-col">
					<span class="text-sm text-muted-foreground"
						>{day(s.at) === today ? '' : `${day(s.at)} · `}{time(s.at)} · {s.number ?? ''}</span
					>
					<span class="truncate text-sm">{s.items}</span>
					{#if s.method}<span class="text-xs text-muted-foreground">{s.method}</span>{/if}
				</div>
				<span class="text-right">
					<span class="block font-medium">{formatETB(s.paid)}</span>
					{#if s.profit !== null}
						<span class="block text-xs text-green-700"
							>{m.quick_sale_profit({ amount: formatETB(s.profit) })}</span
						>
					{/if}
				</span>
				<div class="flex basis-full justify-end sm:basis-auto">
					{#if s.receipt}
						<Button
							variant="ghost"
							size="icon"
							class="size-10"
							aria-label={m.quick_bank_receipt()}
							href={fileUrl(s.receipt)}
							target="_blank"><Paperclip /></Button
						>
					{/if}
					<Button
						variant="ghost"
						size="icon"
						class="size-10"
						aria-label={m.quick_receipt()}
						href={resolve('/dashboard/pos/receipt/[id]', { id: String(s.id) })}
						target="_blank"><Printer /></Button
					>
					{#if shop.can.edit}
						<EditSale
							saleId={s.id}
							endpoint="/dashboard/quick/api/edit"
							icon
							onsaved={() => store.refresh()}
						/>
					{/if}
					{#if shop.can.remove}
						<Button
							variant="ghost"
							size="icon"
							class="size-10 text-destructive"
							aria-label={m.sale_remove()}
							onclick={() => ((removing = s.id), (reason = ''), (problem = ''))}><Undo2 /></Button
						>
					{/if}
				</div>
			</li>
			{#if removing === s.id}
				<li class="flex flex-col gap-2 rounded-lg border border-destructive bg-card p-3">
					<p class="font-medium">{m.sale_remove_title()}</p>
					<p class="text-sm text-muted-foreground">{m.sale_remove_help()}</p>
					<label class="flex flex-col gap-1 text-sm">
						<span>{m.sale_remove_why()}</span>
						<Input class="h-12 text-base" bind:value={reason} maxlength={200} autocomplete="off" />
					</label>
					{#if problem}<p class="text-sm text-destructive" role="alert">{problem}</p>{/if}
					<div class="flex gap-2">
						<Button
							variant="destructive"
							class="h-11 flex-1"
							disabled={busy || reason.trim().length < 3}
							onclick={() => remove(s.id)}>{m.sale_remove_confirm()}</Button
						>
						<Button variant="outline" class="h-11 flex-1" onclick={() => (removing = null)}
							>{m.sale_remove_keep()}</Button
						>
					</div>
				</li>
			{/if}
		{/each}
	</ul>
</div>
