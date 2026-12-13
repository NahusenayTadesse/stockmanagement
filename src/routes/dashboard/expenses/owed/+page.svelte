<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ColumnDef } from '@tanstack/table-core';
	import HandCoins from '@lucide/svelte/icons/hand-coins';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import PageSection from '@nahu/admin-kit/components/PageSection.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import FormDialog from '@nahu/admin-kit/formComponents/FormDialog.svelte';
	import InputComp from '@nahu/admin-kit/formComponents/InputComp.svelte';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { renderSnippet } from '@nahu/admin-kit/components/ui/data-table/index.js';
	import { formatETB } from '@nahu/admin-kit/global';
	import { column, dateCell, longText, moneyColumn, statusCell } from '$lib/table';
	import { reimbursePay } from '$lib/schemas/owed';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();

	type Person = (typeof data.people)[number];
	type Row = (typeof data.rows)[number];
	type Payment = (typeof data.payments)[number];

	let open = $state(false);
	let seed = $state<Record<string, unknown>>({});
	let paying = $state<Person | null>(null);

	/** Everything owed to one person, paid back as one payment. */
	function payBack(person: Person) {
		paying = person;
		seed = {
			userId: person.userId,
			ids: data.rows
				.filter((r) => r.paidById === person.userId)
				.map((r) => r.id)
				.join(','),
			methodId: data.methods[0]?.value ?? 0,
			occurredOn: data.today,
			reference: ''
		};
		open = true;
	}

	const peopleColumns: ColumnDef<Person>[] = [
		column<Person>('name', m.reimburse_person),
		moneyColumn<Person>('total', m.reimburse_owed),
		column<Person>('count', m.expenses_count, ({ row }) =>
			m.reimburse_expenses({ count: row.original.count })
		),
		{
			id: 'pay',
			header: '',
			enableSorting: false,
			cell: ({ row }) => renderSnippet(payCell, row.original)
		}
	];

	const rowColumns: ColumnDef<Row>[] = [
		column<Row>('occurredOn', m.common_date, dateCell),
		column<Row>('paidBy', m.reimburse_person),
		column<Row>('category', m.expenses_category),
		moneyColumn<Row>('amount', m.expenses_amount),
		column<Row>('party', m.expenses_paid_to, (i) => i.getValue() ?? ''),
		column<Row>('description', m.common_note, longText())
	];

	const paymentColumns: ColumnDef<Payment>[] = [
		column<Payment>('occurredOn', m.common_date, dateCell),
		column<Payment>('party', m.reimburse_person, (i) => i.getValue() ?? ''),
		moneyColumn<Payment>('amount', m.expenses_amount),
		column<Payment>('method', m.tax_paid_from, (i) => i.getValue() ?? ''),
		column<Payment>('status', m.common_status, ({ row }) =>
			row.original.status === 'void'
				? statusCell('cancelled', m.sales_tx_status_void())
				: statusCell('confirmed', m.reimburse_payments_title())
		)
	];
</script>

{#snippet payCell(person: Person)}
	{#if data.canPay}
		<div class="flex justify-end">
			<Button size="sm" onclick={() => payBack(person)}>
				<HandCoins class="size-4" />
				{m.reimburse_pay()}
			</Button>
		</div>
	{/if}
{/snippet}

<div class="flex flex-col gap-6">
	<PageHeader title={m.reimburse_title()} description={m.reimburse_intro()}>
		{#snippet actions()}
			<Button href={resolve('/dashboard/expenses')} variant="outline">
				<ArrowLeft class="size-4" />
				{m.nav_expenses()}
			</Button>
		{/snippet}
	</PageHeader>

	{#if data.people.length}
		<DataTable data={data.people} columns={peopleColumns} variant="compact" />
		<PageSection title={m.nav_expenses()}>
			<DataTable
				data={data.rows}
				columns={rowColumns}
				variant="list"
				fileName={m.reimburse_title()}
				facetKeys={['paidBy', 'category']}
				rowHref={(row) => resolve('/dashboard/transactions/[id]', { id: String(row.id) })}
			/>
		</PageSection>
	{:else}
		<Notice tone="info">{m.reimburse_none()}</Notice>
	{/if}

	{#if data.payments.length}
		<PageSection title={m.reimburse_payments_title()}>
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

<FormDialog
	bind:open
	hideTrigger
	{seed}
	title={m.reimburse_pay_title({ name: paying?.name ?? '' })}
	description={paying
		? m.reimburse_pay_desc({ count: paying.count, amount: formatETB(paying.total) })
		: undefined}
	action="?/pay"
	data={data.form}
	schema={reimbursePay}
	submitLabel={m.tax_pay()}
	disabled={!data.canPay}
>
	{#snippet fields({ form, errors })}
		<InputComp {form} {errors} name="userId" type="hidden" />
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
		<InputComp {form} {errors} name="reference" label={m.sales_tx_reference()} />
	{/snippet}
</FormDialog>
