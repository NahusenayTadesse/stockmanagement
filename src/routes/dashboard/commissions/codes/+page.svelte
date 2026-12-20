<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ColumnDef } from '@tanstack/table-core';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Copy from '@lucide/svelte/icons/copy';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import HandCoins from '@lucide/svelte/icons/hand-coins';
	import UserStar from '@lucide/svelte/icons/user-star';
	import Settings from '@lucide/svelte/icons/settings';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import ConfirmAction from '@nahu/admin-kit/components/ConfirmAction.svelte';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { renderSnippet } from '@nahu/admin-kit/components/ui/data-table/index.js';
	import type { Stat } from '@nahu/admin-kit/components/reports/types';
	import { useKit } from '@nahu/admin-kit/context';
	import StatGrid from '../../reports/StatGrid.svelte';
	import CodeDialog from '$lib/components/commissions/CodeDialog.svelte';
	import { promoProblem } from '$lib/commissions';
	import { column, dateCell, moneyColumn, statusCell } from '$lib/table';
	import { ethiopianDay } from '$lib/format';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();
	const kit = useKit();

	let open = $state(false);
	let seed = $state<Record<string, unknown>>({});
	let copied = $state('');

	const STATE = {
		ok: () => statusCell('active', m.commission_code_state_ok()),
		off: () => statusCell('inactive', m.common_inactive()),
		early: () => statusCell('draft', m.commission_code_state_early()),
		expired: () => statusCell('cancelled', m.commission_code_state_expired()),
		used_up: () => statusCell('cancelled', m.commission_code_state_used_up()),
		unknown: () => statusCell('inactive', '')
	};

	const rows = $derived(
		data.codes.map((c) => ({
			...c,
			state: promoProblem(c, data.today) ?? 'ok',
			person: c.person ?? m.commission_code_nobody()
		}))
	);
	type Row = (typeof rows)[number];

	const tiles = $derived<Stat[]>([
		{
			key: 'live',
			label: m.commission_tile_codes_live(),
			value: rows.filter((r) => r.state === 'ok').length,
			format: 'count',
			group: 'codes'
		},
		{
			key: 'uses',
			label: m.commission_tile_code_uses(),
			value: rows.reduce((s, r) => s + r.uses, 0),
			format: 'count',
			group: 'codes'
		},
		{
			key: 'sales',
			label: m.commission_tile_code_sales(),
			value: rows.reduce((s, r) => s + r.sales, 0),
			format: 'money',
			group: 'codes'
		}
	]);

	const columns: ColumnDef<Row>[] = [
		column<Row>('code', m.commission_sale_code, ({ row }) => renderSnippet(codeCell, row.original)),
		column<Row>('person', m.commission_code_whose),
		column<Row>('discountPercent', m.commission_code_discount, ({ row }) =>
			row.original.discountPercent
				? m.commission_sale_code_off({ percent: row.original.discountPercent })
				: '—'
		),
		column<Row>(
			'validTo',
			m.commission_col_valid,
			({ row }) =>
				[
					row.original.validFrom
						? m.commission_from_day({ day: ethiopianDay(row.original.validFrom) })
						: null,
					row.original.validTo
						? m.commission_to_day({ day: ethiopianDay(row.original.validTo) })
						: null
				]
					.filter(Boolean)
					.join(' · ') || m.commission_always()
		),
		column<Row>('uses', m.commission_col_uses, ({ row }) =>
			row.original.maxUses
				? `${row.original.uses} / ${row.original.maxUses}`
				: String(row.original.uses)
		),
		moneyColumn<Row>('sales', m.commission_col_sales),
		column<Row>('lastUsed', m.commission_col_last_used, (info) =>
			info.getValue() ? dateCell(info) : '—'
		),
		column<Row>('state', m.common_status, ({ row }) =>
			STATE[row.original.state as keyof typeof STATE]()
		),
		{
			id: 'actions',
			header: '',
			enableSorting: false,
			cell: ({ row }) => renderSnippet(actionsCell, row.original)
		}
	];

	async function copy(code: string) {
		try {
			await navigator.clipboard.writeText(code);
			copied = code;
			setTimeout(() => (copied = ''), 1500);
		} catch {
			copied = '';
		}
	}

	const links = $derived(
		[
			{ url: '/dashboard/commissions', label: m.nav_commission(), icon: HandCoins },
			{ url: '/dashboard/commissions/people', label: m.nav_sales_people(), icon: UserStar }
		].filter((l) => kit.canOpen(l.url))
	);
</script>

{#snippet codeCell(row: Row)}
	<span class="inline-flex items-center gap-1">
		<span class="font-mono font-semibold">{row.code}</span>
		<Button
			size="icon"
			variant="ghost"
			class="size-7"
			aria-label={m.commission_copy_code({ code: row.code })}
			onclick={(e: MouseEvent) => {
				e.stopPropagation();
				copy(row.code);
			}}><Copy class="size-3.5" /></Button
		>
		{#if copied === row.code}<span class="text-xs text-muted-foreground"
				>{m.commission_copied()}</span
			>{/if}
	</span>
{/snippet}

{#snippet actionsCell(row: Row)}
	{#if data.canManage}
		<div class="flex justify-end gap-1">
			<Button
				size="sm"
				variant="ghost"
				aria-label={m.common_edit()}
				onclick={() => {
					seed = { ...row, person: undefined, state: undefined };
					open = true;
				}}><Pencil class="size-4" /></Button
			>
			<ConfirmAction
				action="?/removeCode"
				label=""
				icon={Trash2}
				variant="ghost"
				title={m.commission_remove_code({ code: row.code })}
				description={row.uses ? m.commission_remove_code_used() : undefined}
				confirmLabel={m.commission_remove()}
				fields={{ id: row.id }}
			/>
		</div>
	{/if}
{/snippet}

<div class="flex flex-col gap-6">
	<PageHeader title={m.nav_promo_codes()} description={m.commission_codes_intro()}>
		{#snippet actions()}
			{#if data.canManage && data.settings.promoCodes}
				<Button
					onclick={() => {
						seed = {};
						open = true;
					}}><Plus class="size-4" />{m.commission_code_new()}</Button
				>
			{/if}
			{#each links as l (l.url)}
				<Button href={l.url} variant="outline"><l.icon class="size-4" />{l.label}</Button>
			{/each}
		{/snippet}
	</PageHeader>

	{#if !data.settings.promoCodes}
		<Notice tone="warning" title={m.commission_codes_off_title()}>
			{m.commission_codes_off_text()}
			{#snippet actions()}
				{#if data.canManage}
					<Button size="sm" href="{resolve('/dashboard/commissions/rates')}#settings"
						><Settings class="size-4" />{m.commission_settings_title()}</Button
					>
				{/if}
			{/snippet}
		</Notice>
	{/if}

	{#if rows.length}
		<StatGrid stats={tiles} columns={3} />
		<DataTable
			data={rows}
			{columns}
			variant="list"
			fileName={m.nav_promo_codes()}
			facetKeys={['person', 'state']}
			getRowId={(row) => String(row.id)}
			rowHref={(row) =>
				row.salesPersonId
					? resolve('/dashboard/commissions/people/[id]', { id: String(row.salesPersonId) })
					: null}
		/>
	{:else}
		<Notice tone="info">{m.commission_codes_empty()}</Notice>
	{/if}
</div>

{#if data.canManage}
	<CodeDialog bind:open form={data.forms.code} people={data.people} {seed} />
{/if}
