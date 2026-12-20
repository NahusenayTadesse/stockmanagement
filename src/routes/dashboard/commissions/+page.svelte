<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ColumnDef } from '@tanstack/table-core';
	import HandCoins from '@lucide/svelte/icons/hand-coins';
	import PencilLine from '@lucide/svelte/icons/pencil-line';
	import UserStar from '@lucide/svelte/icons/user-star';
	import TicketPercent from '@lucide/svelte/icons/ticket-percent';
	import Percent from '@lucide/svelte/icons/percent';
	import Trophy from '@lucide/svelte/icons/trophy';
	import Plus from '@lucide/svelte/icons/plus';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import PageSection from '@nahu/admin-kit/components/PageSection.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { renderSnippet } from '@nahu/admin-kit/components/ui/data-table/index.js';
	import type { Stat } from '@nahu/admin-kit/components/reports/types';
	import { useKit } from '@nahu/admin-kit/context';
	import DatePresets from '$lib/components/filters/DatePresets.svelte';
	import FilterBar from '$lib/components/filters/FilterBar.svelte';
	import DateRangeFields from '$lib/components/filters/DateRangeFields.svelte';
	import StatGrid from '../reports/StatGrid.svelte';
	import Calculator from '$lib/components/commissions/Calculator.svelte';
	import PayDialog from '$lib/components/commissions/PayDialog.svelte';
	import AdjustDialog from '$lib/components/commissions/AdjustDialog.svelte';
	import { column, dateCell, moneyColumn, statusCell, stackedCell } from '$lib/table';
	import { ethiopianDay } from '$lib/format';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();
	const kit = useKit();

	type Row = (typeof data.statement.people)[number];
	type Payment = (typeof data.payments)[number];
	type Bonus = (typeof data.statement.bonuses)[number];

	const s = $derived(data.statement);
	const waitingOn = $derived(s.settings.earnWhen === 'paid');

	let paying = $state<Row | null>(null);
	let payOpen = $state(false);
	let adjusting = $state<Row | null>(null);
	let adjustOpen = $state(false);

	const personHref = (id: number) =>
		resolve('/dashboard/commissions/people/[id]', { id: String(id) });

	const tiles = $derived<Stat[]>([
		{
			key: 'sales',
			label: m.commission_tile_sales(),
			value: s.totals.sales,
			format: 'money',
			group: 'commission',
			hint: m.commission_tile_sales_hint()
		},
		{
			key: 'earned',
			label: m.commission_tile_earned(),
			value: s.totals.earned,
			format: 'money',
			group: 'commission',
			tone: 'positive'
		},
		{
			key: 'owed',
			label: m.commission_tile_owed(),
			value: s.totals.owed,
			format: 'money',
			group: 'commission',
			tone: s.totals.owed > 0 ? 'warning' : undefined,
			hint: m.commission_tile_owed_hint()
		},
		...(waitingOn
			? [
					{
						key: 'waiting',
						label: m.commission_tile_waiting(),
						value: s.totals.waiting,
						format: 'money' as const,
						group: 'commission',
						hint: m.commission_tile_waiting_hint()
					}
				]
			: [
					{
						key: 'paid',
						label: m.commission_tile_paid(),
						value: s.totals.paid,
						format: 'money' as const,
						group: 'commission'
					}
				])
	]);

	const columns = $derived<ColumnDef<Row>[]>([
		column<Row>('name', m.commission_sale_person, ({ row }) =>
			stackedCell(
				row.original.name,
				[
					row.original.kind === 'staff'
						? m.commission_person_staff()
						: m.commission_person_outside(),
					row.original.codes.join(', ')
				]
					.filter(Boolean)
					.join(' · ')
			)
		),
		// What is owed, and paying it, first: what this page is opened for.
		moneyColumn<Row>('owed', m.commission_col_owed),
		{
			id: 'actions',
			header: '',
			enableSorting: false,
			cell: ({ row }) => renderSnippet(rowActions, row.original)
		},
		...(waitingOn ? [moneyColumn<Row>('waiting', m.commission_col_waiting)] : []),
		moneyColumn<Row>('sales', m.commission_col_sales),
		column<Row>('count', m.commission_col_count),
		moneyColumn<Row>('total', m.commission_col_earned),
		moneyColumn<Row>('paid', m.commission_col_paid)
	]);

	const bonusColumns: ColumnDef<Bonus>[] = [
		column<Bonus>(
			'salesPersonId',
			m.commission_sale_person,
			({ row }) => s.people.find((p) => p.id === row.original.salesPersonId)?.name ?? ''
		),
		column<Bonus>('monthName', m.commission_col_month),
		moneyColumn<Bonus>('sales', m.commission_col_sales),
		moneyColumn<Bonus>('earned', m.commission_col_bonus),
		column<Bonus>('ended', m.common_status, ({ row }) =>
			row.original.due === 0
				? statusCell('confirmed', m.commission_bonus_paid())
				: row.original.ended
					? statusCell('pending', m.commission_bonus_due())
					: statusCell('draft', m.commission_bonus_so_far())
		)
	];

	const paymentColumns = $derived<ColumnDef<Payment>[]>([
		column<Payment>('occurredOn', m.common_date, dateCell),
		column<Payment>('party', m.commission_sale_person, (i) => i.getValue() ?? ''),
		moneyColumn<Payment>('amount', m.commission_col_paid_out),
		...(data.payments.some((p) => p.withheld > 0)
			? [moneyColumn<Payment>('withheld', m.commission_col_withheld)]
			: []),
		column<Payment>('method', m.tax_paid_from, (i) => i.getValue() ?? ''),
		column<Payment>('status', m.common_status, ({ row }) =>
			row.original.status === 'void'
				? statusCell('cancelled', m.sales_tx_status_void())
				: statusCell('confirmed', m.commission_paid_status())
		)
	]);

	function href(from: string, to: string) {
		return `${resolve('/dashboard/commissions')}?from=${from}&to=${to}`;
	}

	/** Screens next to this one, for whoever may open them. */
	const links = $derived(
		[
			{ url: '/dashboard/commissions/people', label: m.nav_sales_people(), icon: UserStar },
			{ url: '/dashboard/commissions/codes', label: m.nav_promo_codes(), icon: TicketPercent },
			{ url: '/dashboard/commissions/rates', label: m.nav_commission_rates(), icon: Percent },
			{ url: '/dashboard/reports/sales-people', label: m.nav_top_sellers(), icon: Trophy }
		].filter((l) => kit.canOpen(l.url))
	);
</script>

{#snippet rowActions(row: Row)}
	<div class="flex flex-nowrap justify-start gap-1">
		{#if data.canPay && row.owed > 0}
			<Button
				size="sm"
				onclick={(e: MouseEvent) => {
					e.stopPropagation();
					paying = row;
					payOpen = true;
				}}
			>
				<HandCoins class="size-4" />{m.commission_pay()}
			</Button>
		{/if}
		{#if data.canPay}
			<Button
				size="sm"
				variant="ghost"
				aria-label={m.commission_adjust_title({ name: row.name })}
				onclick={(e: MouseEvent) => {
					e.stopPropagation();
					adjusting = row;
					adjustOpen = true;
				}}
			>
				<PencilLine class="size-4" /><span class="sm:sr-only">{m.commission_adjust()}</span>
			</Button>
		{/if}
	</div>
{/snippet}

<div class="flex flex-col gap-6">
	<PageHeader title={m.nav_commission()} description={m.commission_intro()}>
		{#snippet actions()}
			{#each links as l (l.url)}
				<Button href={l.url} variant="outline">
					<l.icon class="size-4" />{l.label}
				</Button>
			{/each}
		{/snippet}
	</PageHeader>

	{#if !s.people.length}
		<Notice tone="info" title={m.commission_empty_title()}>
			{m.commission_empty_text()}
			{#snippet actions()}
				{#if data.canManage}
					<Button href="{resolve('/dashboard/commissions/people')}?new=1" size="sm">
						<Plus class="size-4" />{m.commission_person_new()}
					</Button>
				{/if}
			{/snippet}
		</Notice>
	{:else}
		{#if !data.rules.length}
			<Notice tone="warning" title={m.commission_no_rates_title()}>
				{m.commission_no_rates_text()}
				{#snippet actions()}
					{#if data.canManage}
						<Button href={resolve('/dashboard/commissions/rates')} size="sm">
							<Percent class="size-4" />{m.commission_set_rates()}
						</Button>
					{/if}
				{/snippet}
			</Notice>
		{/if}

		<FilterBar submitLabel={m.reports_show()}>
			<DateRangeFields
				from={data.from}
				to={data.to}
				fromLabel={m.reports_from()}
				toLabel={m.reports_to()}
			/>
			{#snippet after()}
				<DatePresets presets={data.presets} from={data.from} to={data.to} {href} />
			{/snippet}
		</FilterBar>

		<p class="-mt-2 text-sm text-muted-foreground">
			{m.commission_period({ from: ethiopianDay(data.from), to: ethiopianDay(data.to) })}
		</p>

		<StatGrid stats={tiles} />

		<DataTable
			data={s.people}
			{columns}
			variant="list"
			fileName={m.nav_commission()}
			getRowId={(row) => String(row.id)}
			rowHref={(row) => personHref(row.id)}
			rowClass={(row) => (row.isActive ? null : 'opacity-60')}
		/>

		{#if s.bonuses.length}
			<PageSection title={m.commission_bonuses_title()} hint={m.commission_bonuses_hint()}>
				<DataTable data={s.bonuses} columns={bonusColumns} variant="compact" />
			</PageSection>
		{/if}
	{/if}

	{#if data.people.length}
		<Calculator people={data.people} items={data.items} rules={data.rules} today={data.today} />
	{/if}

	{#if data.payments.length}
		<PageSection title={m.commission_payments_title()}>
			<DataTable
				data={data.payments}
				columns={paymentColumns}
				variant="compact"
				rowHref={(row) => resolve('/dashboard/transactions/[id]', { id: String(row.id) })}
				rowClass={(row) => (row.status === 'void' ? 'line-through opacity-60' : null)}
			/>
		</PageSection>
	{/if}
</div>

{#if data.canPay}
	<PayDialog
		bind:open={payOpen}
		form={data.forms.pay}
		methods={data.methods}
		today={data.today}
		person={paying}
	/>
	<AdjustDialog
		bind:open={adjustOpen}
		form={data.forms.adjust}
		today={data.today}
		person={adjusting}
	/>
{/if}
