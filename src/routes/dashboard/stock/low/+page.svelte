<script lang="ts">
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { useKit } from '@nahu/admin-kit/context';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import { linkColumn, quantityColumn, column } from '$lib/table';
	import { useRowLink } from '$lib/rowLink';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();
	const kit = useKit();
	const rowLink = useRowLink();
	type Row = (typeof data.rows)[number];
	const columns = [
		linkColumn<Row>('name', m.common_item, 'item', (r) => ({ id: r.id, name: r.name })),
		column<Row>('sku', m.stock_col_code),
		quantityColumn<Row>('onHand', m.stock_on_hand),
		quantityColumn<Row>('reorderLevel', m.stock_reorder_at)
	];
</script>

<PageHeader title={m.admin_home_low()} description={m.admin_home_stock_scope()} />
<div class="my-4 flex flex-wrap items-center justify-between gap-3">
	<!-- Only past the ceiling, which no store reaches; the table counts its own rows. -->
	<p>
		{#if data.rows.length < data.total}
			{m.admin_home_preview_count({ shown: data.rows.length, total: data.total })}
		{/if}
	</p>
	{#if kit.canOpen('/dashboard/purchasing/reorder')}<Button
			href="{resolve('/dashboard/purchasing/reorder')}?branch={page.url.searchParams.get(
				'branch'
			) ?? 0}">{m.admin_home_reorder()}</Button
		>{/if}
</div>
<DataTable
	data={data.rows}
	{columns}
	fileName={m.admin_home_low()}
	rowHref={(r) => rowLink('item', r.id)}
/>
