<script lang="ts" generics="Row extends { id: number | string }">
	import ConfirmAction from '@nahu/admin-kit/components/ConfirmAction.svelte';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import X from '@lucide/svelte/icons/x';
	import type { BulkAction } from '$lib/bulk';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * The bar over a list while rows are ticked: how many, what can be done to them, and a way to
	 * untick them all. Each button asks first, and once an action went through the ticks clear.
	 *
	 *     let selected = $state<Row[]>([]);
	 *     <BulkActions bind:selected actions={[...activeActions(), deleteAction()]} />
	 *     <DataTable bind:selected getRowId={(r) => String(r.id)} … />
	 */
	let {
		selected = $bindable(),
		actions
	}: {
		/** The ticked rows, bound to the table's `selected`. */
		selected: Row[];
		actions: BulkAction<Row>[];
	} = $props();

	const runs = $derived(
		actions.map((action) => {
			const rows = action.applies ? selected.filter(action.applies) : selected;
			return { ...action, count: rows.length, ids: rows.map((row) => row.id).join(',') };
		})
	);
</script>

{#if selected.length}
	<div
		class="flex flex-wrap items-center gap-2 rounded-md border bg-muted/50 px-3 py-2"
		role="toolbar"
		aria-label={m.common_bulk_toolbar()}
	>
		<span class="me-auto text-sm font-medium"
			>{m.common_bulk_selected({ count: selected.length })}</span
		>
		{#each runs as run (run.action)}
			<ConfirmAction
				action={run.action}
				label={run.label(run.count)}
				title={run.title(run.count)}
				description={run.description}
				icon={run.icon}
				variant={run.variant ?? 'outline'}
				disabled={!run.count}
				fields={{ ids: run.ids }}
				ondone={() => (selected = [])}
			/>
		{/each}
		<Button variant="ghost" onclick={() => (selected = [])}>
			<X />
			{m.common_bulk_clear()}
		</Button>
	</div>
{/if}
