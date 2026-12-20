<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import type { ColumnDef } from '@tanstack/table-core';
	import Plus from '@lucide/svelte/icons/plus';
	import HandCoins from '@lucide/svelte/icons/hand-coins';
	import TicketPercent from '@lucide/svelte/icons/ticket-percent';
	import Percent from '@lucide/svelte/icons/percent';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import { selectColumn } from '@nahu/admin-kit/components/Table/select-column';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import type { Stat } from '@nahu/admin-kit/components/reports/types';
	import { renderSnippet } from '@nahu/admin-kit/components/ui/data-table/index.js';
	import { formatETB } from '@nahu/admin-kit/global';
	import { useKit } from '@nahu/admin-kit/context';
	import BulkActions from '$lib/components/BulkActions.svelte';
	import { activeActions } from '$lib/bulk';
	import StatGrid from '../../reports/StatGrid.svelte';
	import PersonDialog from '$lib/components/commissions/PersonDialog.svelte';
	import Target from '$lib/components/commissions/Target.svelte';
	import { ACTIVE_LABELS, activeCell, column, moneyColumn, stackedCell } from '$lib/table';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();
	const kit = useKit();

	let open = $state(false);

	// "Add a sales person" from another screen lands here with the dialog open.
	onMount(() => {
		if (page.url.searchParams.get('new') && data.canManage) open = true;
	});

	const rows = $derived(
		data.people.map((p) => ({
			...p,
			status: p.isActive,
			kindLabel: p.kind === 'staff' ? m.commission_person_staff() : m.commission_person_outside()
		}))
	);
	type View = (typeof rows)[number];
	let selected = $state<View[]>([]);

	const tiles = $derived<Stat[]>([
		{
			key: 'people',
			label: m.commission_tile_people(),
			value: data.people.filter((p) => p.isActive).length,
			format: 'count',
			group: 'people'
		},
		{
			key: 'month',
			label: m.commission_tile_month_sales(),
			value: data.people.reduce((s, p) => s + p.monthSales, 0),
			format: 'money',
			group: 'people'
		},
		{
			key: 'owed',
			label: m.commission_tile_owed(),
			value: data.people.reduce((s, p) => s + Math.max(0, p.owed), 0),
			format: 'money',
			group: 'people',
			tone: 'warning'
		}
	]);

	const baseColumns: ColumnDef<View>[] = [
		column<View>('name', m.common_name, ({ row }) =>
			stackedCell(row.original.name, row.original.phone)
		),
		column<View>('kindLabel', m.commission_person_kind),
		column<View>('codes', m.nav_promo_codes, ({ row }) => row.original.codes.join(', ') || '—'),
		{
			id: 'target',
			accessorKey: 'monthSales',
			header: m.commission_col_this_month(),
			cell: ({ row }) => renderSnippet(target, row.original)
		},
		moneyColumn<View>('owed', m.commission_col_owed),
		column<View>('status', m.common_status, ({ row }) => activeCell(row.original.isActive))
	];
	const columns = $derived(
		data.canManage ? [selectColumn<View>((r) => r.name), ...baseColumns] : baseColumns
	);

	const links = $derived(
		[
			{ url: '/dashboard/commissions', label: m.nav_commission(), icon: HandCoins },
			{ url: '/dashboard/commissions/codes', label: m.nav_promo_codes(), icon: TicketPercent },
			{ url: '/dashboard/commissions/rates', label: m.nav_commission_rates(), icon: Percent }
		].filter((l) => kit.canOpen(l.url))
	);
</script>

{#snippet target(row: View)}
	<Target sales={row.monthSales} target={row.monthlyTarget} />
{/snippet}

<div class="flex flex-col gap-6">
	<PageHeader title={m.nav_sales_people()} description={m.commission_people_intro()}>
		{#snippet actions()}
			{#if data.canManage}
				<Button onclick={() => (open = true)}
					><Plus class="size-4" />{m.commission_person_new()}</Button
				>
			{/if}
			{#each links as l (l.url)}
				<Button href={l.url} variant="outline"><l.icon class="size-4" />{l.label}</Button>
			{/each}
		{/snippet}
	</PageHeader>

	{#if !data.settings.staff && !data.settings.outsiders}
		<Notice tone="warning">{m.commission_people_none_allowed()}</Notice>
	{/if}

	{#if data.people.length}
		<StatGrid stats={tiles} columns={3} />
		{#if data.canManage}<BulkActions bind:selected actions={activeActions<View>()} />{/if}
		<DataTable
			data={rows}
			{columns}
			bind:selected
			getRowId={(row) => String(row.id)}
			fileName={m.nav_sales_people()}
			facetKeys={['status', 'kindLabel']}
			facetValueLabels={{ status: ACTIVE_LABELS }}
			tabs="status"
			rowHref={(row) => resolve('/dashboard/commissions/people/[id]', { id: String(row.id) })}
		/>
	{:else}
		<Notice tone="info" title={m.commission_empty_title()}>
			{m.commission_people_empty({ example: formatETB(500) })}
			{#snippet actions()}
				{#if data.canManage}
					<Button size="sm" onclick={() => (open = true)}
						><Plus class="size-4" />{m.commission_person_new()}</Button
					>
				{/if}
			{/snippet}
		</Notice>
	{/if}
</div>

{#if data.canManage}
	<PersonDialog
		bind:open
		form={data.forms.person}
		staff={data.staff}
		allowStaff={data.settings.staff}
		allowOutsiders={data.settings.outsiders}
		takenCodes={data.takenCodes}
	/>
{/if}
