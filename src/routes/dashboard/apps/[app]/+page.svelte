<script lang="ts">
	import AppOverview from '@nahu/admin-kit/components/apps/AppOverview.svelte';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { useKit } from '@nahu/admin-kit/context';
	import Calculator from '@lucide/svelte/icons/calculator';
	import FileText from '@lucide/svelte/icons/file-text';
	import ShoppingCart from '@lucide/svelte/icons/shopping-cart';
	import Banknote from '@lucide/svelte/icons/banknote';
	import Plus from '@lucide/svelte/icons/plus';
	import type { Component } from 'svelte';
	import type { IconProps } from '@lucide/svelte';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();

	const kit = useKit();

	type Action = { href: string; label: () => string; icon: Component<IconProps> };

	/**
	 * Each app's main actions, beside its title: the screens most visits to the app are for. Those
	 * the viewer cannot open — or that belong to a feature the business turned off — are left out.
	 */
	const MAIN: Record<string, Action[]> = {
		sales: [
			{ href: '/dashboard/sales/new', label: () => m.sales_record_title(), icon: Plus },
			{ href: '/dashboard/pos', label: () => m.nav_pos(), icon: Calculator }
		],
		inventory: [
			{ href: '/dashboard/stock/documents', label: () => m.nav_documents(), icon: FileText }
		],
		purchasing: [
			{ href: '/dashboard/purchasing', label: () => m.nav_purchase_orders(), icon: ShoppingCart }
		],
		money: [{ href: '/dashboard/transactions', label: () => m.nav_transactions(), icon: Banknote }]
	};

	const main = $derived((MAIN[data.app] ?? []).filter((action) => kit.canOpen(action.href)));
	const app = $derived(kit.apps.find((entry) => entry.id === data.app));
</script>

<svelte:head><title>{app?.title}</title></svelte:head>

<AppOverview {app} tasks={data.tasks}>
	{#snippet actions()}
		{#each main as action, i (action.href)}
			<Button href={action.href} size="lg" variant={i === 0 ? 'default' : 'outline'}>
				<action.icon />
				{action.label()}
			</Button>
		{/each}
	{/snippet}
</AppOverview>
