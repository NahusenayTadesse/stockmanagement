<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ColumnDef } from '@tanstack/table-core';
	import ArrowRightLeft from '@lucide/svelte/icons/arrow-right-left';
	import Settings from '@lucide/svelte/icons/settings';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import type { Stat } from '@nahu/admin-kit/components/reports/types';
	import FormDialog from '@nahu/admin-kit/formComponents/FormDialog.svelte';
	import InputComp from '@nahu/admin-kit/formComponents/InputComp.svelte';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { formatETB } from '@nahu/admin-kit/global';
	import StatGrid from '../reports/StatGrid.svelte';
	import { column, dateCell, moneyColumn, stackedCell } from '$lib/table';
	import { ethiopianDay } from '$lib/format';
	import { cents } from '$lib/money';
	import { moveSchema } from '$lib/schemas/balances';
	import { PAYMENT_KIND_CHOICES } from '$lib/schemas/transactions';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();

	type Row = (typeof data.balances)[number];

	const kindName = (kind: string) =>
		PAYMENT_KIND_CHOICES.find((k) => k.value === kind)?.name ?? kind;
	const held = (kinds: string[]) =>
		cents(
			data.balances
				.filter((b) => b.isActive && kinds.includes(b.kind))
				.reduce((s, b) => s + b.balance, 0)
		);

	const tiles = $derived<Stat[]>([
		{
			key: 'total',
			label: m.balances_total(),
			value: cents(data.balances.filter((b) => b.isActive).reduce((s, b) => s + b.balance, 0)),
			format: 'money',
			group: 'balances'
		},
		{
			key: 'cash',
			label: m.balances_cash(),
			value: held(['cash']),
			format: 'money',
			group: 'balances'
		},
		{
			key: 'bank',
			label: m.balances_bank(),
			value: held(['bank', 'cheque']),
			format: 'money',
			group: 'balances'
		},
		{
			key: 'mobile',
			label: m.balances_mobile(),
			value: held(['mobile_money']),
			format: 'money',
			group: 'balances'
		}
	]);

	const columns: ColumnDef<Row>[] = [
		column<Row>('name', m.balances_method, ({ row }) =>
			stackedCell(row.original.name, row.original.accountNumber)
		),
		column<Row>('kind', m.admin_pm_kind, ({ row }) => kindName(row.original.kind)),
		column<Row>(
			'openingBalance',
			m.balances_opening,
			({ row }) =>
				stackedCell(
					formatETB(row.original.openingBalance),
					row.original.openingDate &&
						m.balances_opening_on({ date: ethiopianDay(row.original.openingDate) })
				),
			{ align: 'right' }
		),
		moneyColumn<Row>('moneyIn', m.balances_money_in),
		moneyColumn<Row>('moneyOut', m.balances_money_out),
		column<Row>(
			'balance',
			m.balances_balance,
			({ row }) =>
				stackedCell(
					formatETB(row.original.balance),
					row.original.balance < 0 && m.balances_overdrawn()
				),
			{ align: 'right' }
		),
		column<Row>('unverified', m.balances_unverified, ({ row }) =>
			row.original.unverified ? m.balances_unverified_count({ count: row.original.unverified }) : ''
		),
		column<Row>('lastOn', m.balances_last, dateCell)
	];

	let moveOpen = $state(false);
	let moveSeed = $state<Record<string, unknown>>({});
	function move() {
		const cash = data.balances.find((b) => b.isActive && b.kind === 'cash');
		const bank = data.balances.find((b) => b.isActive && b.kind === 'bank');
		moveSeed = {
			fromId: cash?.id ?? 0,
			toId: bank?.id ?? 0,
			amount: undefined,
			occurredOn: data.today,
			reference: '',
			description: '',
			branchId: 0,
			file: undefined
		};
		moveOpen = true;
	}
	const branches = $derived([{ value: 0, name: m.sales_whole_business() }, ...data.branches]);
</script>

<div class="flex flex-col gap-6">
	<PageHeader title={m.balances_title()} description={m.balances_intro()}>
		{#snippet actions()}
			{#if data.canSetOpening}
				<Button href={resolve('/dashboard/admin-panel/payment-methods')} variant="outline">
					<Settings class="size-4" />
					{m.balances_set_opening()}
				</Button>
			{/if}
			{#if data.canMove && data.methods.length > 1}
				<Button onclick={move}><ArrowRightLeft class="size-4" /> {m.balances_move()}</Button>
			{/if}
		{/snippet}
	</PageHeader>

	{#if data.noOpening}
		<Notice tone="info" title={m.balances_no_opening_title()}>
			{m.balances_no_opening_text()}
			{#snippet actions()}
				{#if data.canSetOpening}
					<Button href={resolve('/dashboard/admin-panel/payment-methods')} size="sm">
						{m.balances_set_opening()}
					</Button>
				{/if}
			{/snippet}
		</Notice>
	{/if}

	{#if data.overdrawn.length}
		<Notice tone="warning" title={m.balances_overdrawn_title()}>
			{m.balances_overdrawn_text({ names: data.overdrawn.join(', ') })}
		</Notice>
	{/if}

	<StatGrid stats={tiles} />

	<DataTable
		data={data.balances}
		{columns}
		variant="list"
		fileName={m.balances_title()}
		rowHref={(row) => resolve('/dashboard/balances/[id]', { id: String(row.id) })}
		rowClass={(row) => (!row.isActive ? 'opacity-60' : null)}
	/>
</div>

<FormDialog
	bind:open={moveOpen}
	hideTrigger
	seed={moveSeed}
	title={m.balances_move()}
	description={m.balances_move_desc()}
	action="?/move"
	data={data.moveForm}
	schema={moveSchema}
	submitLabel={m.balances_move_save()}
	multipart
	disabled={!data.canMove}
>
	{#snippet fields({ form, errors })}
		<InputComp
			{form}
			{errors}
			name="fromId"
			type="select"
			label={m.balances_move_from()}
			items={data.methods}
			required
		/>
		<InputComp
			{form}
			{errors}
			name="toId"
			type="select"
			label={m.balances_move_to()}
			items={data.methods}
			required
		/>
		<InputComp
			{form}
			{errors}
			name="amount"
			type="number"
			step="0.01"
			label={m.balances_move_amount()}
			placeholder="0.00"
			required
		/>
		<InputComp
			{form}
			{errors}
			name="occurredOn"
			type="date"
			label={m.balances_move_when()}
			year
			required
		/>
		<InputComp
			{form}
			{errors}
			name="reference"
			label={m.sales_tx_reference()}
			description={m.balances_move_reference_hint()}
		/>
		<InputComp
			{form}
			{errors}
			name="description"
			label={m.expenses_note_optional()}
			placeholder={m.balances_move_note_placeholder()}
		/>
		<InputComp
			{form}
			{errors}
			name="file"
			type="file"
			label={m.sales_receipt_attach()}
			placeholder={m.sales_file_placeholder()}
		/>
		{#if data.branches.length > 1}
			<InputComp
				{form}
				{errors}
				name="branchId"
				type="select"
				label={m.common_branch()}
				items={branches}
			/>
		{/if}
	{/snippet}
</FormDialog>
