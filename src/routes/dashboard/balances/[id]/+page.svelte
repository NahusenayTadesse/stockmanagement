<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ColumnDef } from '@tanstack/table-core';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import type { Stat } from '@nahu/admin-kit/components/reports/types';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { formatETB } from '@nahu/admin-kit/global';
	import FilterBar from '$lib/components/filters/FilterBar.svelte';
	import DateRangeFields from '$lib/components/filters/DateRangeFields.svelte';
	import DatePresets from '$lib/components/filters/DatePresets.svelte';
	import StatGrid from '../../reports/StatGrid.svelte';
	import { column, dateCell, longText, stackedCell, statusCell } from '$lib/table';
	import { ethiopianDay } from '$lib/format';
	import { PURPOSE_LABELS } from '$lib/schemas/transactions';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();
	const l = $derived(data.ledger);

	type Row = (typeof data.ledger.rows)[number];

	const tiles = $derived<Stat[]>([
		{
			key: 'bf',
			label: m.balances_brought_forward(),
			value: l.broughtForward,
			format: 'money',
			group: 'book'
		},
		{ key: 'in', label: m.balances_money_in(), value: l.moneyIn, format: 'money', group: 'book' },
		{
			key: 'out',
			label: m.balances_money_out(),
			value: l.moneyOut,
			format: 'money',
			group: 'book'
		},
		{ key: 'end', label: m.balances_closing(), value: l.closing, format: 'money', group: 'book' }
	]);

	/** What a movement was: its purpose, and for a transfer the other method. */
	function what(row: Row) {
		const purpose = PURPOSE_LABELS[row.purpose] ?? row.purpose;
		if (row.purpose === 'transfer' && row.otherMethod) {
			const other =
				row.direction === 'out'
					? m.balances_to_other({ method: row.otherMethod })
					: m.balances_from_other({ method: row.otherMethod });
			return stackedCell(purpose, other);
		}
		return stackedCell(purpose, row.party);
	}

	const columns: ColumnDef<Row>[] = [
		column<Row>('occurredOn', m.common_date, dateCell),
		column<Row>('purpose', m.sales_for, ({ row }) => what(row.original)),
		column<Row>('description', m.common_note, longText()),
		column<Row>('reference', m.sales_tx_reference, (i) => i.getValue() ?? ''),
		column<Row>(
			'amount',
			m.balances_money_in,
			({ row }) => (row.original.direction === 'in' ? formatETB(row.original.amount) : ''),
			{ align: 'right' }
		),
		{
			id: 'out',
			header: () => m.balances_money_out(),
			meta: { align: 'right' },
			cell: ({ row }) => (row.original.direction === 'out' ? formatETB(row.original.amount) : '')
		},
		column<Row>(
			'balance',
			m.balances_balance,
			({ row }) => (row.original.voided ? '' : formatETB(row.original.balance)),
			{ align: 'right' }
		),
		column<Row>('status', m.common_status, ({ row }) =>
			row.original.voided
				? statusCell('cancelled', m.sales_tx_status_void())
				: row.original.status === 'verified'
					? statusCell('confirmed', m.sales_tx_status_verified())
					: statusCell('pending', m.sales_tx_status_recorded())
		)
	];

	function presetHref(from: string, to: string) {
		const params = new URLSearchParams({ from, to });
		return `${resolve('/dashboard/balances/[id]', { id: String(l.method.id) })}?${params}`;
	}
</script>

<div class="flex flex-col gap-6">
	<PageHeader
		title={m.balances_book({ method: l.method.name })}
		description={m.balances_book_intro({
			method: l.method.name,
			from: ethiopianDay(data.period.from),
			to: ethiopianDay(data.period.to)
		})}
	>
		{#snippet actions()}
			<Button href={resolve('/dashboard/balances')} variant="outline">
				<ArrowLeft class="size-4" />
				{m.balances_all()}
			</Button>
		{/snippet}
	</PageHeader>

	<FilterBar submitLabel={m.sales_apply()}>
		<DateRangeFields
			from={data.period.from}
			to={data.period.to}
			fromLabel={m.sales_from()}
			toLabel={m.sales_to_date()}
		/>
		{#snippet after()}
			<DatePresets
				presets={data.presets}
				from={data.period.from}
				to={data.period.to}
				href={presetHref}
			/>
		{/snippet}
	</FilterBar>

	{#if l.method.openingDate && l.method.openingDate > data.period.from}
		<Notice tone="info">
			{m.balances_counted_from({
				amount: formatETB(l.method.openingBalance),
				date: ethiopianDay(l.method.openingDate)
			})}
		</Notice>
	{/if}

	<StatGrid stats={tiles} />

	{#if l.rows.length}
		<DataTable
			data={l.rows}
			{columns}
			variant="list"
			fileName={m.balances_book({ method: l.method.name })}
			rowHref={(row) => resolve('/dashboard/transactions/[id]', { id: String(row.id) })}
			rowClass={(row) => (row.voided ? 'line-through opacity-60' : null)}
		/>
	{:else}
		<Notice tone="info">{m.balances_empty()}</Notice>
	{/if}
</div>
