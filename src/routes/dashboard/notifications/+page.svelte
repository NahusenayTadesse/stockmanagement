<script lang="ts">
	import CheckCheck from '@lucide/svelte/icons/check-check';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import { selectColumn } from '@nahu/admin-kit/components/Table/select-column';
	import { resolve } from '$app/paths';
	import BulkActions from '$lib/components/BulkActions.svelte';
	import type { BulkAction } from '$lib/bulk';
	import { labels } from '$lib/format';
	import { m } from '$lib/paraglide/messages.js';
	import { columns as baseColumns, STATE_LABELS } from './columns';

	let { data } = $props();

	type Row = (typeof data.rows)[number];
	let selected = $state<Row[]>([]);
	const columns = [selectColumn<Row>((row) => row.title), ...baseColumns];
	const bulkActions: BulkAction<Row>[] = [
		{
			action: '?/read',
			label: (count) => m.notify_mark_read({ count }),
			title: (count) => m.notify_mark_read_title({ count }),
			description: m.notify_mark_read_desc(),
			icon: CheckCheck,
			applies: (row) => !row.read
		}
	];
</script>

<div class="flex flex-col gap-4">
	<PageHeader title={m.notify_title()} description={m.notify_intro()} />

	<div class="flex flex-col gap-2">
		<BulkActions bind:selected actions={bulkActions} />
		<DataTable
			data={data.rows}
			{columns}
			bind:selected
			getRowId={(row) => String(row.id)}
			fileName={m.notify_title()}
			facetKeys={['state']}
			facetValueLabels={{ state: labels(STATE_LABELS) }}
			tabs="state"
			rowHref={(row) => resolve('/dashboard/notifications/[id]', { id: String(row.id) })}
		/>
	</div>
</div>
