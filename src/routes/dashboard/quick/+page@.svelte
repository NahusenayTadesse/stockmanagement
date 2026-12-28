<script lang="ts">
	import { onMount } from 'svelte';
	import { dev } from '$app/environment';
	import { resolve } from '$app/paths';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import Boxes from '@lucide/svelte/icons/boxes';
	import ReceiptText from '@lucide/svelte/icons/receipt-text';
	import ShoppingBag from '@lucide/svelte/icons/shopping-bag';
	import { QuickStore } from '$lib/quick/store.svelte';
	import QuickSell from '$lib/quick/QuickSell.svelte';
	import QuickStock from '$lib/quick/QuickStock.svelte';
	import QuickSales from '$lib/quick/QuickSales.svelte';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();

	// svelte-ignore state_referenced_locally
	const store = new QuickStore(data.state);
	let tab = $state<'sell' | 'stock' | 'sales'>('sell');

	onMount(() => {
		void store.start();
		// So the page opens with no connection (see `src/service-worker.ts`).
		if (!dev && 'serviceWorker' in navigator) {
			navigator.serviceWorker.register('/service-worker.js').catch(() => undefined);
		}
	});

	const tabs = $derived([
		{ id: 'sell' as const, label: m.quick_tab_sell(), icon: ShoppingBag },
		{ id: 'stock' as const, label: m.quick_tab_stock(), icon: Boxes },
		{ id: 'sales' as const, label: m.quick_tab_sales(), icon: ReceiptText }
	]);

	const status = $derived(
		!store.online
			? {
					tone: 'bg-amber-100 text-amber-900',
					text: store.waiting.length
						? `${m.quick_status_offline()} · ${m.quick_status_waiting({ count: store.waiting.length })}`
						: m.quick_status_offline()
				}
			: store.waiting.length
				? {
						tone: 'bg-blue-100 text-blue-900',
						text: store.syncing
							? m.quick_status_sending()
							: m.quick_status_waiting({ count: store.waiting.length })
					}
				: { tone: 'bg-green-100 text-green-900', text: m.quick_status_synced() }
	);

	async function place(id: number) {
		store.remembered.setPlace(id);
		await store.refresh(id);
	}
</script>

<svelte:head><title>{m.quick_title()}</title></svelte:head>

<div class="mx-auto flex min-h-dvh max-w-2xl flex-col bg-background">
	<header
		class="sticky top-0 z-20 flex items-center gap-2 border-b bg-background/95 px-3 py-2 backdrop-blur"
	>
		<a
			href={resolve('/dashboard')}
			class="flex size-10 items-center justify-center rounded-md hover:bg-muted"
			aria-label={m.quick_menu()}><ArrowLeft class="size-5" /></a
		>
		<h1 class="flex-1 truncate text-lg font-semibold">{m.quick_title()}</h1>
		{#if store.state.places.length > 1}
			<select
				class="h-9 max-w-36 rounded-md border border-input bg-background px-2 text-sm"
				aria-label={m.quick_place()}
				value={store.state.locationId}
				onchange={(e) => place(Number(e.currentTarget.value))}
			>
				{#each store.state.places as p (p.value)}
					<option value={p.value}>{p.name}</option>
				{/each}
			</select>
		{/if}
		<span class="rounded-full px-3 py-1 text-xs font-medium {status.tone}" role="status"
			>{status.text}</span
		>
	</header>

	{#if store.signedOut}
		<p class="m-3 rounded-md bg-amber-50 p-3 text-sm text-amber-900" role="alert">
			{m.quick_signed_out()}
			<a class="font-medium underline" href={resolve('/login')}>{m.quick_sign_in()}</a>
		</p>
	{/if}

	<main class="flex-1 p-3 pb-28">
		{#if store.state.locationId === null}
			<p class="p-6 text-center text-muted-foreground">{m.quick_empty()}</p>
		{:else if tab === 'sell'}
			<QuickSell {store} onAddItem={() => (tab = 'stock')} />
		{:else if tab === 'stock'}
			<QuickStock {store} onSell={() => (tab = 'sell')} />
		{:else}
			<QuickSales {store} />
		{/if}
	</main>

	<nav
		class="fixed inset-x-0 bottom-0 z-40 border-t bg-background"
		style="padding-bottom: env(safe-area-inset-bottom)"
		aria-label={m.quick_title()}
	>
		<div class="mx-auto grid max-w-2xl grid-cols-3">
			{#each tabs as t (t.id)}
				<button
					type="button"
					class="flex h-16 flex-col items-center justify-center gap-1 text-xs {tab === t.id
						? 'font-semibold text-primary'
						: 'text-muted-foreground'}"
					aria-current={tab === t.id ? 'page' : undefined}
					onclick={() => (tab = t.id)}
				>
					<t.icon class="size-5" />
					{t.label}
				</button>
			{/each}
		</div>
	</nav>
</div>
