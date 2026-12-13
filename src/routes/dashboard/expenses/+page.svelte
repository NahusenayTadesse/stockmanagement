<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ColumnDef } from '@tanstack/table-core';
	import Plus from '@lucide/svelte/icons/plus';
	import Copy from '@lucide/svelte/icons/copy';
	import SquarePen from '@lucide/svelte/icons/square-pen';
	import Ban from '@lucide/svelte/icons/ban';
	import Banknote from '@lucide/svelte/icons/banknote';
	import Paperclip from '@lucide/svelte/icons/paperclip';
	import TrendingUp from '@lucide/svelte/icons/trending-up';
	import HandCoins from '@lucide/svelte/icons/hand-coins';
	import Ellipsis from '@lucide/svelte/icons/ellipsis';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import ReportChart from '@nahu/admin-kit/components/reports/ReportChart.svelte';
	import type { ReportChartData, Stat } from '@nahu/admin-kit/components/reports/types';
	import FormDialog from '@nahu/admin-kit/formComponents/FormDialog.svelte';
	import InputComp from '@nahu/admin-kit/formComponents/InputComp.svelte';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { Input } from '@nahu/admin-kit/components/ui/input/index.js';
	import * as DropdownMenu from '@nahu/admin-kit/components/ui/dropdown-menu/index.js';
	import * as Collapsible from '@nahu/admin-kit/components/ui/collapsible/index.js';
	import { renderSnippet } from '@nahu/admin-kit/components/ui/data-table/index.js';
	import { useKit } from '@nahu/admin-kit/context';
	import FilterBar from '$lib/components/filters/FilterBar.svelte';
	import FilterField from '$lib/components/filters/FilterField.svelte';
	import FilterSelect from '$lib/components/filters/FilterSelect.svelte';
	import DateRangeFields from '$lib/components/filters/DateRangeFields.svelte';
	import DatePresets from '$lib/components/filters/DatePresets.svelte';
	import NewExpenseCategory from '$lib/components/quick/NewExpenseCategory.svelte';
	import ShowWhenRefused from '$lib/components/ShowWhenRefused.svelte';
	import StatGrid from '../reports/StatGrid.svelte';
	import { column, dateCell, moneyColumn, longText, stackedCell } from '$lib/table';
	import { ethiopianDay } from '$lib/format';
	import { expenseSave, expenseVoid } from '$lib/schemas/expenses';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();
	const kit = useKit();
	const f = $derived(data.filters);

	type Row = (typeof data.rows)[number];

	// ── The one form: record, correct, record again ──────────────────────────────────────────
	let open = $state(false);
	let mode = $state<'new' | 'edit' | 'again'>('new');
	let seed = $state<Record<string, unknown>>({});
	let more = $state(false);
	let newCategory = $state<NewExpenseCategory>();

	const blank = () => ({
		id: 0,
		amount: undefined,
		expenseCategoryId: 0,
		occurredOn: data.today,
		paymentMethodId: data.defaultMethod,
		party: '',
		description: '',
		reference: '',
		receiptNumber: '',
		branchId: 0,
		paidByUserId: '',
		confirmDuplicate: false,
		file: undefined
	});

	function record() {
		mode = 'new';
		seed = blank();
		more = false;
		open = true;
	}

	/** The same expense again — this month's rent like last month's — dated today. */
	function again(row: Row) {
		mode = 'again';
		seed = {
			...blank(),
			amount: Math.abs(row.total),
			expenseCategoryId: row.expenseCategoryId ?? 0,
			paymentMethodId: row.paymentMethodId ?? data.defaultMethod,
			party: row.party ?? '',
			description: row.description ?? '',
			branchId: row.branchId ?? 0,
			paidByUserId: row.paidByUserId ?? ''
		};
		more = false;
		open = true;
	}

	function edit(row: Row) {
		mode = 'edit';
		seed = {
			id: row.id,
			amount: Number(row.amount),
			expenseCategoryId: row.expenseCategoryId ?? 0,
			occurredOn: row.occurredOn,
			paymentMethodId: row.paymentMethodId ?? 0,
			party: row.party ?? '',
			description: row.description ?? '',
			reference: row.reference ?? '',
			receiptNumber: row.receiptNumber ?? '',
			branchId: row.branchId ?? 0,
			paidByUserId: row.paidByUserId ?? '',
			confirmDuplicate: false,
			file: undefined
		};
		more = Boolean(row.reference || row.receiptNumber || row.branchId);
		open = true;
	}

	let voidOpen = $state(false);
	let voidSeed = $state<{ id: number; reason: string }>({ id: 0, reason: '' });
	function takeBack(row: Row) {
		voidSeed = { id: row.id, reason: '' };
		voidOpen = true;
	}

	const formTitle = $derived(
		mode === 'edit'
			? m.expenses_correct()
			: mode === 'again'
				? m.expenses_record_again()
				: m.expenses_record()
	);
	const methods = $derived([{ value: 0, name: m.sales_not_said_option() }, ...data.methods]);
	const branches = $derived([{ value: 0, name: m.sales_whole_business() }, ...data.branches]);
	const payers = $derived([{ value: '', name: m.expenses_business_paid() }, ...data.staff]);

	/** How it was paid: the method, or the staff member who paid it themselves and whether they were paid back. */
	function paidWith(row: Row) {
		if (!row.paidByUserId) return row.method ?? '';
		return stackedCell(
			m.expenses_own_pocket({ name: row.paidBy ?? '' }),
			row.reimbursementId ? m.expenses_paid_back() : m.expenses_owed_back()
		);
	}

	// ── Figures ───────────────────────────────────────────────────────────────────────────────
	const top = $derived(data.summary.categories[0]);
	const tiles = $derived<Stat[]>([
		{
			key: 'total',
			label: m.expenses_total(),
			value: data.summary.total,
			format: 'money',
			group: 'expenses',
			tone: 'negative',
			compare: {
				value: data.previousTotal,
				label: m.expenses_vs_before(),
				lowerIsBetter: true
			}
		},
		{
			key: 'top',
			label: m.expenses_biggest(),
			value: top?.amount ?? 0,
			format: 'money',
			group: 'expenses',
			hint: top ? m.expenses_biggest_hint({ category: top.category, share: top.share }) : undefined
		},
		{
			key: 'day',
			label: m.expenses_per_day(),
			value: data.summary.perDay,
			format: 'money',
			group: 'expenses'
		},
		{
			key: 'count',
			label: m.expenses_count(),
			value: data.summary.count,
			format: 'count',
			group: 'expenses'
		}
	]);

	/** Seven slices at most; the rest as "Other". */
	const slices = $derived.by(() => {
		const list = data.summary.categories.filter((c) => c.amount > 0);
		if (list.length <= 7) return list;
		const rest = list.slice(6).reduce((s, c) => s + c.amount, 0);
		return [...list.slice(0, 6), { category: m.expenses_other_slice(), amount: rest, share: 0 }];
	});
	const byCategory = $derived<ReportChartData>({
		key: 'by-category',
		title: m.expenses_where_it_went(),
		group: 'expenses',
		kind: 'doughnut',
		money: true,
		labels: slices.map((c) => c.category),
		series: [{ label: m.expenses_total(), data: slices.map((c) => c.amount) }]
	});
	const overTime = $derived<ReportChartData>({
		key: 'over-time',
		title: m.expenses_over_time(),
		group: 'expenses',
		kind: 'bar',
		money: true,
		labels: data.overTime.labels,
		series: [{ label: m.expenses_total(), data: data.overTime.spent }]
	});

	// ── The list ──────────────────────────────────────────────────────────────────────────────
	const columns: ColumnDef<Row>[] = [
		column<Row>('occurredOn', m.common_date, dateCell),
		column<Row>('category', m.expenses_category),
		moneyColumn<Row>('total', m.expenses_amount),
		column<Row>('party', m.expenses_paid_to, (i) => i.getValue() ?? ''),
		column<Row>('description', m.common_note, longText()),
		column<Row>('method', m.sales_paid_by, ({ row }) => paidWith(row.original)),
		column<Row>('recordedBy', m.expenses_recorded_by, ({ row }) =>
			stackedCell(
				row.original.recordedBy,
				row.original.voided && m.expenses_voided_because({ reason: row.original.voidReason ?? '' })
			)
		),
		{
			id: 'actions',
			header: '',
			enableSorting: false,
			cell: ({ row }) => renderSnippet(actionsCell, row.original)
		}
	];

	function presetHref(from: string, to: string) {
		const params = new URLSearchParams({
			from,
			to,
			...(f.categoryId && { category: String(f.categoryId) }),
			...(f.methodId && { method: String(f.methodId) }),
			...(f.branchId && { branch: String(f.branchId) }),
			...(f.q && { q: f.q })
		});
		return `${resolve('/dashboard/expenses')}?${params}`;
	}
</script>

{#snippet actionsCell(row: Row)}
	<div class="flex items-center justify-end gap-1">
		{#if row.receipt}
			<Button
				href={resolve('/dashboard/files/[name]', { name: row.receipt })}
				target="_blank"
				size="icon"
				variant="ghost"
				title={m.expenses_see_receipt()}
				aria-label={m.expenses_see_receipt()}><Paperclip class="size-4" /></Button
			>
		{/if}
		<DropdownMenu.Root>
			<DropdownMenu.Trigger>
				{#snippet child({ props })}
					<Button {...props} size="icon" variant="ghost" aria-label={m.expenses_actions()}>
						<Ellipsis class="size-4" />
					</Button>
				{/snippet}
			</DropdownMenu.Trigger>
			<DropdownMenu.Content align="end">
				{#if data.canManage}
					<DropdownMenu.Item onclick={() => again(row)}>
						<Copy />
						{m.expenses_record_again()}
					</DropdownMenu.Item>
					{#if !row.voided && (row.status !== 'verified' || data.isOwner)}
						<DropdownMenu.Item onclick={() => edit(row)}>
							<SquarePen />
							{m.expenses_correct()}
						</DropdownMenu.Item>
						<DropdownMenu.Item variant="destructive" onclick={() => takeBack(row)}>
							<Ban />
							{m.expenses_void()}
						</DropdownMenu.Item>
					{/if}
				{/if}
				{#if kit.canOpen('/dashboard/transactions')}
					<DropdownMenu.Item>
						{#snippet child({ props })}
							<a {...props} href={resolve('/dashboard/transactions/[id]', { id: String(row.id) })}
								><Banknote /> {m.expenses_open_in_book()}</a
							>
						{/snippet}
					</DropdownMenu.Item>
				{/if}
			</DropdownMenu.Content>
		</DropdownMenu.Root>
	</div>
{/snippet}

{#if data.canManage}<NewExpenseCategory bind:this={newCategory} />{/if}

<div class="flex flex-col gap-6">
	<PageHeader
		title={m.nav_expenses()}
		description={m.expenses_intro({ from: ethiopianDay(f.from), to: ethiopianDay(f.to) })}
	>
		{#snippet actions()}
			{#if kit.canOpen('/dashboard/expenses/owed')}
				<Button href={resolve('/dashboard/expenses/owed')} variant="outline">
					<HandCoins class="size-4" />
					{m.expenses_see_owed()}
				</Button>
			{/if}
			{#if kit.canOpen('/dashboard/reports/profit')}
				<Button href={resolve('/dashboard/reports/profit')} variant="outline">
					<TrendingUp class="size-4" />
					{m.expenses_see_profit()}
				</Button>
			{/if}
			{#if data.canManage}
				<Button onclick={record}><Plus class="size-4" /> {m.expenses_record()}</Button>
			{/if}
		{/snippet}
	</PageHeader>

	<FilterBar submitLabel={m.sales_apply()}>
		<DateRangeFields
			from={f.from}
			to={f.to}
			fromLabel={m.sales_from()}
			toLabel={m.sales_to_date()}
		/>
		<FilterSelect
			name="category"
			label={m.expenses_category()}
			value={f.categoryId}
			anyLabel={m.expenses_any_category()}
			anyValue={0}
			options={data.categories}
		/>
		<FilterSelect
			name="method"
			label={m.sales_paid_by()}
			value={f.methodId}
			anyLabel={m.sales_any_method()}
			anyValue={0}
			options={data.methods}
		/>
		{#if data.branches.length > 1}
			<FilterSelect
				name="branch"
				label={m.common_branch()}
				value={f.branchId}
				anyLabel={m.sales_all_branches()}
				anyValue={0}
				options={data.branches}
			/>
		{/if}
		<FilterField label={m.common_search()} for="q">
			<Input id="q" name="q" value={f.q} placeholder={m.expenses_search_placeholder()} />
		</FilterField>
		{#snippet after()}
			<DatePresets presets={data.presets} from={f.from} to={f.to} href={presetHref}>
				<Button href={resolve('/dashboard/expenses')} size="sm" variant="ghost"
					>{m.sales_reset()}</Button
				>
			</DatePresets>
		{/snippet}
	</FilterBar>

	{#if data.rows.length === 0}
		<Notice tone="info" title={m.expenses_empty_title()}>
			{m.expenses_empty_text()}
			{#snippet actions()}
				{#if data.canManage}
					<Button onclick={record} size="sm"><Plus class="size-4" /> {m.expenses_record()}</Button>
				{/if}
			{/snippet}
		</Notice>
	{:else}
		<StatGrid stats={tiles} />

		{#if data.summary.total > 0}
			<div class="grid gap-4 lg:grid-cols-2">
				<ReportChart chart={byCategory} />
				<ReportChart chart={overTime} />
			</div>
		{/if}

		<DataTable
			data={data.rows}
			{columns}
			variant="list"
			fileName={m.expenses_file({ from: f.from, to: f.to })}
			facetKeys={['category', 'method']}
			facetLabels={{ category: m.expenses_category(), method: m.sales_paid_by() }}
			rowClass={(r) => (r.voided ? 'line-through opacity-60' : null)}
		/>
	{/if}
</div>

<FormDialog
	bind:open
	hideTrigger
	{seed}
	title={formTitle}
	description={mode === 'again' ? m.expenses_again_hint() : undefined}
	action="?/save"
	data={data.form}
	schema={expenseSave}
	submitLabel={mode === 'edit' ? m.expenses_save_changes() : m.expenses_save()}
	multipart
	disabled={!data.canManage}
>
	{#snippet fields({ form, errors, values })}
		<InputComp {form} {errors} name="id" type="hidden" />
		<InputComp
			{form}
			{errors}
			name="amount"
			type="number"
			step="0.01"
			label={m.expenses_how_much()}
			placeholder="0.00"
			required
		/>
		<InputComp
			{form}
			{errors}
			name="expenseCategoryId"
			type="combo"
			label={m.expenses_what_for()}
			items={data.categories}
			create={async (typed) => newCategory?.open(typed)}
			required
		/>
		<InputComp
			{form}
			{errors}
			name="occurredOn"
			type="date"
			label={m.expenses_when()}
			year
			required
		/>
		{#if data.staff.length}
			<InputComp
				{form}
				{errors}
				name="paidByUserId"
				type="select"
				label={m.expenses_who_paid()}
				items={payers}
				description={values.paidByUserId ? m.expenses_who_paid_hint() : undefined}
			/>
		{/if}
		{#if data.methods.length > 1 && !values.paidByUserId}
			<InputComp
				{form}
				{errors}
				name="paymentMethodId"
				type="select"
				label={m.sales_paid_by()}
				items={methods}
			/>
		{/if}
		<InputComp
			{form}
			{errors}
			name="party"
			label={m.expenses_paid_to_optional()}
			placeholder={m.expenses_paid_to_placeholder()}
		/>
		<InputComp
			{form}
			{errors}
			name="description"
			label={m.expenses_note_optional()}
			placeholder={m.expenses_note_placeholder()}
		/>
		<ShowWhenRefused {form} {errors} name="confirmDuplicate">
			<InputComp
				{form}
				{errors}
				name="confirmDuplicate"
				type="checkboxSingle"
				placeholder={m.expenses_record_anyway()}
			/>
		</ShowWhenRefused>
		{#if !values.id}
			<InputComp
				{form}
				{errors}
				name="file"
				type="file"
				label={m.expenses_receipt_photo()}
				placeholder={m.sales_file_placeholder()}
			/>
		{/if}
		<Collapsible.Root bind:open={more}>
			<Collapsible.Trigger>
				{#snippet child({ props })}
					<Button {...props} type="button" variant="ghost" size="sm" class="gap-1 px-0">
						<ChevronDown class="size-4 transition-transform {more ? 'rotate-180' : ''}" />
						{m.expenses_more_details()}
					</Button>
				{/snippet}
			</Collapsible.Trigger>
			<Collapsible.Content class="flex flex-col gap-4 pt-2">
				<InputComp
					{form}
					{errors}
					name="receiptNumber"
					label={m.sales_receipt_invoice_no()}
					placeholder={m.sales_as_printed()}
				/>
				<InputComp
					{form}
					{errors}
					name="reference"
					label={m.sales_tx_reference()}
					placeholder={m.sales_reference_long_placeholder()}
					description={m.sales_tx_reference_hint()}
				/>
				{#if data.branches.length > 1}
					<InputComp
						{form}
						{errors}
						name="branchId"
						type="select"
						label={m.common_branch()}
						items={branches}
						description={m.expenses_branch_hint()}
					/>
				{/if}
			</Collapsible.Content>
		</Collapsible.Root>
	{/snippet}
</FormDialog>

<FormDialog
	bind:open={voidOpen}
	hideTrigger
	seed={voidSeed}
	title={m.expenses_void_title()}
	description={m.expenses_void_hint()}
	action="?/void"
	data={data.voidForm}
	schema={expenseVoid}
	submitLabel={m.expenses_void()}
	submitVariant="destructive"
	submitIcon={Ban}
	disabled={!data.canManage}
>
	{#snippet fields({ form, errors })}
		<InputComp {form} {errors} name="id" type="hidden" />
		<InputComp
			{form}
			{errors}
			name="reason"
			type="textarea"
			label={m.expenses_void_reason()}
			placeholder={m.expenses_void_placeholder()}
			required
		/>
	{/snippet}
</FormDialog>
