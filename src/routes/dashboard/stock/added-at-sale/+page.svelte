<script lang="ts">
	import CheckCheck from '@lucide/svelte/icons/check-check';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import { selectColumn } from '@nahu/admin-kit/components/Table/select-column';
	import BulkActions from '$lib/components/BulkActions.svelte';
	import type { BulkAction } from '$lib/bulk';
	import { labels } from '$lib/format';
	import { m } from '$lib/paraglide/messages.js';
	import { columns as baseColumns, STATE_LABELS } from './columns';

	let { data } = $props();

	type Row = (typeof data.rows)[number];
	let selected = $state<Row[]>([]);
	const columns = $derived(
		data.canCheck
			? [selectColumn<Row>((row) => `${row.number} ${row.item}`), ...baseColumns]
			: baseColumns
	);
	const bulkActions = $derived<BulkAction<Row>[]>([
		{
			action: '?/check',
			label: (count) => m.stock_added_at_sale_check({ count }),
			title: (count) => m.stock_added_at_sale_check_title({ count }),
			description: m.stock_added_at_sale_check_desc(),
			icon: CheckCheck,
			// Someone else checks what a seller added: their own stay waiting.
			applies: (row) => row.state === 'to_check' && row.soldById !== data.userId
		}
	]);
</script>

<div class="flex flex-col gap-4">
	<PageHeader title={m.stock_added_at_sale_title()} description={m.stock_added_at_sale_intro()} />

	<div class="flex flex-col gap-2">
		{#if data.canCheck}<BulkActions bind:selected actions={bulkActions} />{/if}
		<DataTable
			data={data.rows}
			{columns}
			bind:selected
			getRowId={(row) => String(row.lineId)}
			fileName={m.stock_added_at_sale_title()}
			facetKeys={['state', 'location', 'soldBy']}
			facetValueLabels={{ state: labels(STATE_LABELS) }}
			tabs="state"
		/>
	</div>
</div>
