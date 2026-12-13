<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ColumnDef } from '@tanstack/table-core';
	import Landmark from '@lucide/svelte/icons/landmark';
	import ChartColumn from '@lucide/svelte/icons/chart-column';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import PageSection from '@nahu/admin-kit/components/PageSection.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import { selectColumn } from '@nahu/admin-kit/components/Table/select-column';
	import type { Stat } from '@nahu/admin-kit/components/reports/types';
	import FormDialog from '@nahu/admin-kit/formComponents/FormDialog.svelte';
	import InputComp from '@nahu/admin-kit/formComponents/InputComp.svelte';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { renderSnippet } from '@nahu/admin-kit/components/ui/data-table/index.js';
	import { useKit } from '@nahu/admin-kit/context';
	import { formatETB } from '@nahu/admin-kit/global';
	import StatGrid from '../reports/StatGrid.svelte';
	import { column, dateCell, moneyColumn, stackedCell, statusCell } from '$lib/table';
	import { cents } from '$lib/money';
	import { monthTaxPay, withholdingPay } from '$lib/schemas/owed';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();
	const kit = useKit();

	type Owed = (typeof data.withholding)[number];
	type Month = (typeof data.months)[number];
	type Payment = (typeof data.payments)[number];

	const tiles = $derived<Stat[]>([
		{
			key: 'withholding',
			label: m.tax_owed_total(),
			value: data.totals.withholding,
			format: 'money',
			group: 'tax'
		},
		{ key: 'vat', label: m.tax_vat_left(), value: data.totals.vat, format: 'money', group: 'tax' },
		{ key: 'tot', label: m.tax_tot_left(), value: data.totals.tot, format: 'money', group: 'tax' }
	]);
	const hasTot = $derived(data.months.some((mo) => mo.tot > 0 || mo.totPaid > 0));

	// ── Withholding ───────────────────────────────────────────────────────────────────────────
	let selected = $state<Owed[]>([]);
	/** The ticked rows still owed: once paid, a row leaves the list and the ticks with it. */
	const ticked = $derived(selected.filter((r) => data.withholding.some((w) => w.id === r.id)));
	const selectedTotal = $derived(cents(ticked.reduce((s, r) => s + r.withheld, 0)));
	let payOpen = $state(false);
	let paySeed = $state<Record<string, unknown>>({});
	let payCount = $state(0);
	let payAmount = $state(0);
	function payWithholding() {
		payCount = ticked.length;
		payAmount = selectedTotal;
		paySeed = {
			ids: ticked.map((r) => r.id).join(','),
			methodId: data.methods[0]?.value ?? 0,
			occurredOn: data.today,
			reference: ''
		};
		payOpen = true;
	}

	const owedColumns: ColumnDef<Owed>[] = [
		selectColumn<Owed>((row) => `${row.party} ${row.withheld}`),
		column<Owed>('occurredOn', m.common_date, dateCell),
		column<Owed>('party', m.purchasing_col_supplier, ({ row }) =>
			stackedCell(row.original.party, row.original.tin && `TIN ${row.original.tin}`)
		),
		moneyColumn<Owed>('amount', m.tax_paid_supplier),
		moneyColumn<Owed>('withheld', m.tax_withheld),
		column<Owed>('receipt', m.tax_receipt, (i) => i.getValue() ?? m.tax_no_receipt())
	];

	// ── VAT and TOT ───────────────────────────────────────────────────────────────────────────
	let monthOpen = $state(false);
	let monthSeed = $state<Record<string, unknown>>({});
	let monthTitle = $state('');
	function payMonth(month: Month, taxKind: 'vat' | 'tot') {
		monthTitle = m.tax_month_payment_title({
			kind: taxKind === 'vat' ? m.tax_kind_vat() : m.tax_kind_tot(),
			month: month.name
		});
		monthSeed = {
			taxKind,
			taxMonth: month.key,
			amount: taxKind === 'vat' ? month.vatLeft : month.totLeft,
			methodId: data.methods[0]?.value ?? 0,
			occurredOn: data.today,
			reference: ''
		};
		monthOpen = true;
	}

	const monthColumns = $derived<ColumnDef<Month>[]>([
		column<Month>('name', m.tax_month, ({ row }) =>
			stackedCell(row.original.name, row.original.current && m.tax_this_month())
		),
		moneyColumn<Month>('output', m.tax_output_vat),
		moneyColumn<Month>('input', m.tax_input_vat),
		moneyColumn<Month>('vatPayable', m.tax_vat_payable),
		...(hasTot ? [moneyColumn<Month>('tot', m.tax_tot)] : []),
		column<Month>(
			'vatPaid',
			m.tax_paid,
			({ row }) => formatETB(cents(row.original.vatPaid + row.original.totPaid)),
			{ align: 'right' }
		),
		column<Month>(
			'vatLeft',
			m.tax_left,
			({ row }) => formatETB(cents(row.original.vatLeft + row.original.totLeft)),
			{ align: 'right' }
		),
		{
			id: 'pay',
			header: '',
			enableSorting: false,
			cell: ({ row }) => renderSnippet(monthPayCell, row.original)
		}
	]);

	const KIND_NAMES: Record<string, () => string> = {
		withholding: m.tax_kind_withholding,
		vat: m.tax_kind_vat,
		tot: m.tax_kind_tot,
		other: m.tax_kind_other
	};
	const paymentColumns: ColumnDef<Payment>[] = [
		column<Payment>('occurredOn', m.common_date, dateCell),
		column<Payment>('taxKind', m.sales_for, ({ row }) =>
			stackedCell(KIND_NAMES[row.original.taxKind ?? 'other']?.() ?? '', row.original.monthName)
		),
		moneyColumn<Payment>('amount', m.expenses_amount),
		column<Payment>('method', m.tax_paid_from, (i) => i.getValue() ?? ''),
		column<Payment>('reference', m.sales_tx_reference, (i) => i.getValue() ?? ''),
		column<Payment>('status', m.common_status, ({ row }) =>
			row.original.status === 'void'
				? statusCell('cancelled', m.sales_tx_status_void())
				: row.original.status === 'verified'
					? statusCell('confirmed', m.sales_tx_status_verified())
					: statusCell('pending', m.sales_tx_status_recorded())
		)
	];
</script>

{#snippet monthPayCell(month: Month)}
	{#if data.canPay && !month.current}
		<div class="flex justify-end gap-1">
			{#if month.vatLeft > 0}
				<Button size="sm" variant="outline" onclick={() => payMonth(month, 'vat')}>
					{m.tax_record_vat()}
				</Button>
			{/if}
			{#if month.totLeft > 0}
				<Button size="sm" variant="outline" onclick={() => payMonth(month, 'tot')}>
					{m.tax_record_tot()}
				</Button>
			{/if}
		</div>
	{/if}
{/snippet}

<div class="flex flex-col gap-6">
	<PageHeader title={m.tax_title()} description={m.tax_intro()}>
		{#snippet actions()}
			{#if kit.canOpen('/dashboard/reports')}
				<Button href={resolve('/dashboard/reports')} variant="outline">
					<ChartColumn class="size-4" />
					{m.tax_see_report()}
				</Button>
			{/if}
		{/snippet}
	</PageHeader>

	<StatGrid stats={tiles} columns={3} />

	<PageSection title={m.tax_withholding_title()} hint={m.tax_withholding_hint()}>
		{#snippet actions()}
			{#if data.canPay && ticked.length}
				<Button onclick={payWithholding}>
					<Landmark class="size-4" />
					{m.tax_pay_selected({ count: ticked.length, amount: formatETB(selectedTotal) })}
				</Button>
			{/if}
		{/snippet}
		{#if data.withholding.length}
			<DataTable
				data={data.withholding}
				columns={owedColumns}
				bind:selected
				getRowId={(row) => String(row.id)}
				variant="list"
				fileName={m.tax_withholding_title()}
				rowHref={(row) => resolve('/dashboard/transactions/[id]', { id: String(row.id) })}
			/>
		{:else}
			<Notice tone="success">{m.tax_withholding_none()}</Notice>
		{/if}
	</PageSection>

	<PageSection title={m.tax_months_title()} hint={m.tax_months_hint()}>
		<DataTable data={data.months} columns={monthColumns} variant="compact" />
	</PageSection>

	<PageSection title={m.tax_payments_title()}>
		{#if data.payments.length}
			<DataTable
				data={data.payments}
				columns={paymentColumns}
				variant="compact"
				rowHref={(row) => resolve('/dashboard/transactions/[id]', { id: String(row.id) })}
				rowClass={(row) => (row.status === 'void' ? 'line-through opacity-60' : null)}
			/>
		{:else}
			<Notice tone="info">{m.tax_payments_none()}</Notice>
		{/if}
	</PageSection>
</div>

<FormDialog
	bind:open={payOpen}
	hideTrigger
	seed={paySeed}
	title={m.tax_pay_withholding()}
	description={m.tax_pay_withholding_desc({ count: payCount, amount: formatETB(payAmount) })}
	action="?/withholding"
	data={data.withholdingForm}
	schema={withholdingPay}
	submitLabel={m.tax_pay()}
	disabled={!data.canPay}
>
	{#snippet fields({ form, errors })}
		<InputComp {form} {errors} name="ids" type="hidden" />
		<InputComp
			{form}
			{errors}
			name="methodId"
			type="select"
			label={m.tax_paid_from()}
			items={data.methods}
			required
		/>
		<InputComp
			{form}
			{errors}
			name="occurredOn"
			type="date"
			label={m.tax_paid_on()}
			year
			required
		/>
		<InputComp
			{form}
			{errors}
			name="reference"
			label={m.sales_tx_reference()}
			description={m.tax_reference_hint()}
		/>
	{/snippet}
</FormDialog>

<FormDialog
	bind:open={monthOpen}
	hideTrigger
	seed={monthSeed}
	title={monthTitle}
	action="?/month"
	data={data.monthForm}
	schema={monthTaxPay}
	submitLabel={m.tax_pay()}
	disabled={!data.canPay}
>
	{#snippet fields({ form, errors })}
		<InputComp {form} {errors} name="taxKind" type="hidden" />
		<InputComp {form} {errors} name="taxMonth" type="hidden" />
		<InputComp
			{form}
			{errors}
			name="amount"
			type="number"
			step="0.01"
			label={m.balances_move_amount()}
			required
		/>
		<InputComp
			{form}
			{errors}
			name="methodId"
			type="select"
			label={m.tax_paid_from()}
			items={data.methods}
			required
		/>
		<InputComp
			{form}
			{errors}
			name="occurredOn"
			type="date"
			label={m.tax_paid_on()}
			year
			required
		/>
		<InputComp
			{form}
			{errors}
			name="reference"
			label={m.sales_tx_reference()}
			description={m.tax_reference_hint()}
		/>
	{/snippet}
</FormDialog>
