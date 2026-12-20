<script lang="ts">
	import { resolve } from '$app/paths';
	import HandCoins from '@lucide/svelte/icons/hand-coins';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import ReportChart from '@nahu/admin-kit/components/reports/ReportChart.svelte';
	import type { ReportChartData, Stat } from '@nahu/admin-kit/components/reports/types';
	import * as Card from '@nahu/admin-kit/components/ui/card/index.js';
	import * as Tabs from '@nahu/admin-kit/components/ui/tabs/index.js';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { useKit } from '@nahu/admin-kit/context';
	import { formatETB } from '@nahu/admin-kit/global';
	import DatePresets from '$lib/components/filters/DatePresets.svelte';
	import ReportFilterBar from '../ReportFilterBar.svelte';
	import ReportTable from '../ReportTable.svelte';
	import StatGrid from '../StatGrid.svelte';
	import { ethiopianDay } from '$lib/format';
	import {
		branchColumns,
		categoryColumns,
		expenseColumns,
		itemColumns,
		periodColumns,
		sellerColumns,
		statementColumns,
		type StatementRow
	} from './columns';
	import { m } from '$lib/paraglide/messages.js';
	import { getLocale } from '$lib/paraglide/runtime';

	let { data } = $props();
	const kit = useKit();

	const r = $derived(data.report);
	const t = $derived(r.totals);
	const p = $derived(r.previous);
	const period = $derived({ from: ethiopianDay(data.from), to: ethiopianDay(data.to) });
	const before = $derived(
		m.profit_vs_before({
			from: ethiopianDay(r.previousRange.from),
			to: ethiopianDay(r.previousRange.to)
		})
	);
	const canRecordExpenses = $derived(data.tracksExpenses && kit.canOpen('/dashboard/expenses'));

	let tab = $state('items');

	/** Birr in a sentence, as the tiles write it: ብር in Amharic, ETB in English. */
	const birr = (amount: number) => formatETB(amount, getLocale() === 'am');

	function href(from: string, to: string) {
		const params = new URLSearchParams({
			from,
			to,
			...(data.branchId && { branch: String(data.branchId) })
		});
		return `${resolve('/dashboard/reports/profit')}?${params}`;
	}

	/** The headline, in a sentence anyone can read. */
	const headline = $derived(
		t.sales === 0 && t.expenses === 0
			? m.profit_headline_nothing()
			: t.net >= 0
				? m.profit_headline_made({ amount: birr(t.net) })
				: m.profit_headline_lost({ amount: birr(-t.net) })
	);

	const tiles = $derived<Stat[]>([
		{
			key: 'sales',
			label: m.profit_sales(),
			value: t.sales,
			format: 'money',
			group: 'profit',
			hint:
				t.discounts > 0
					? m.profit_discounts_hint({ amount: birr(t.discounts) })
					: m.profit_sales_hint(),
			compare: { value: p.sales, label: before }
		},
		{
			key: 'gross',
			label: m.profit_gross(),
			value: t.gross,
			format: 'money',
			group: 'profit',
			tone: t.gross >= 0 ? 'positive' : 'negative',
			hint: t.grossMargin === null ? undefined : m.profit_margin_hint({ margin: t.grossMargin }),
			compare: { value: p.gross, label: before }
		},
		{
			key: 'expenses',
			label: m.profit_expenses_and_losses(),
			value: t.expenses + t.losses + t.commission,
			format: 'money',
			group: 'profit',
			tone: 'negative',
			hint:
				t.commission !== 0
					? m.profit_expenses_commission_hint({
							expenses: birr(t.expenses),
							losses: birr(t.losses),
							commission: birr(t.commission)
						})
					: t.losses > 0
						? m.profit_expenses_hint({
								expenses: birr(t.expenses),
								losses: birr(t.losses)
							})
						: undefined,
			compare: {
				value: p.expenses + p.losses + p.commission,
				label: before,
				lowerIsBetter: true
			}
		},
		{
			key: 'net',
			label: m.profit_net(),
			value: t.net,
			format: 'money',
			group: 'profit',
			tone: t.net >= 0 ? 'positive' : 'negative',
			hint: t.netMargin === null ? undefined : m.profit_margin_hint({ margin: t.netMargin }),
			compare: { value: p.net, label: before }
		}
	]);

	/** The working, top to bottom, as the owner would do it on paper. */
	const statement = $derived.by<StatementRow[]>(() => {
		const share = (n: number) => (t.sales > 0 ? Math.round((n / t.sales) * 1000) / 10 : null);
		const rows: StatementRow[] = [
			{
				key: 'sales',
				line: m.profit_line_sales(),
				amount: t.sales,
				ofSales: t.sales > 0 ? 100 : null
			},
			{ key: 'cost', line: m.profit_line_cost(), amount: -t.cost, ofSales: share(t.cost) },
			{
				key: 'gross',
				line: m.profit_line_gross(),
				amount: t.gross,
				ofSales: t.grossMargin,
				total: true
			}
		];
		if (t.losses !== 0) {
			rows.push({
				key: 'losses',
				line: m.profit_line_losses(),
				amount: -t.losses,
				ofSales: share(t.losses)
			});
		}
		if (t.commission !== 0) {
			rows.push({
				key: 'commission',
				line: m.profit_line_commission(),
				amount: -t.commission,
				ofSales: share(t.commission)
			});
		}
		rows.push({
			key: 'expenses',
			line: m.profit_line_expenses(),
			amount: -t.expenses,
			ofSales: share(t.expenses)
		});
		if (t.otherIncome !== 0) {
			rows.push({
				key: 'other',
				line: m.profit_line_other_income(),
				amount: t.otherIncome,
				ofSales: share(t.otherIncome)
			});
		}
		rows.push({
			key: 'net',
			line: m.profit_line_net(),
			amount: t.net,
			ofSales: t.netMargin,
			total: true
		});
		return rows;
	});

	const chart = $derived<ReportChartData>({
		key: 'profit-over-time',
		title: r.chart.byDay ? m.profit_chart_days() : m.profit_chart_months(),
		description: m.profit_chart_desc(),
		group: 'profit',
		kind: 'bar',
		money: true,
		wide: true,
		labels: r.chart.labels,
		series: [
			{ label: m.profit_gross(), data: r.chart.gross },
			{ label: m.profit_expenses_and_losses(), data: r.chart.costs },
			{ label: m.profit_net(), data: r.chart.net, type: 'line' }
		]
	});

	const expenseChart = $derived<ReportChartData>({
		key: 'profit-expenses',
		title: m.expenses_where_it_went(),
		group: 'profit',
		kind: 'doughnut',
		money: true,
		labels: r.expenses.slice(0, 7).map((e) => e.category),
		series: [{ label: m.profit_line_expenses(), data: r.expenses.slice(0, 7).map((e) => e.amount) }]
	});

	const file = (what: string) => m.profit_file({ what, from: data.from, to: data.to });
</script>

<div class="flex flex-col gap-6">
	<PageHeader title={m.nav_profit()} description={m.profit_intro()}>
		{#snippet actions()}
			{#if canRecordExpenses}
				<Button href={resolve('/dashboard/expenses')} variant="outline">
					<HandCoins class="size-4" />
					{m.nav_expenses()}
				</Button>
			{/if}
		{/snippet}
	</PageHeader>

	<ReportFilterBar branches={data.branches} branchId={data.branchId} from={data.from} to={data.to}>
		{#snippet after()}
			<DatePresets presets={data.presets} from={data.from} to={data.to} {href} />
		{/snippet}
	</ReportFilterBar>

	<Card.Root>
		<Card.Header>
			<Card.Description>{m.profit_period(period)}</Card.Description>
			<Card.Title
				class="text-2xl {t.net < 0
					? 'text-destructive'
					: t.net > 0
						? 'text-emerald-700 dark:text-emerald-400'
						: ''}"
			>
				{headline}
			</Card.Title>
		</Card.Header>
		<Card.Content>
			<DataTable
				data={statement}
				columns={statementColumns}
				variant="compact"
				search={false}
				paginate={false}
				rowNumbers={false}
				fileName={file(m.profit_statement())}
				rowClass={(row) => (row.total ? 'font-semibold bg-muted/40' : null)}
			/>
		</Card.Content>
	</Card.Root>

	<StatGrid stats={tiles} />

	{#if r.uncosted.length}
		<Notice tone="warning" title={m.profit_uncosted_title({ count: r.uncosted.length })}>
			{m.profit_uncosted_text({
				items: r.uncosted
					.slice(0, 5)
					.map((u) => u.item)
					.join(', ')
			})}
		</Notice>
	{/if}
	{#if r.belowCost > 0}
		<Notice tone="warning" title={m.profit_below_cost_title({ count: r.belowCost })}>
			{m.profit_below_cost_text()}
		</Notice>
	{/if}
	{#if data.tracksExpenses && t.expenses === 0 && t.sales > 0}
		<Notice tone="info" title={m.profit_no_expenses_title()}>
			{m.profit_no_expenses_text()}
			{#snippet actions()}
				{#if canRecordExpenses}
					<Button href={resolve('/dashboard/expenses')} size="sm">{m.expenses_record()}</Button>
				{/if}
			{/snippet}
		</Notice>
	{/if}
	{#if r.wholeBusinessExpenses > 0}
		<Notice tone="info">
			{m.profit_whole_business({ amount: birr(r.wholeBusinessExpenses) })}
		</Notice>
	{/if}

	{#if t.sales !== 0 || t.expenses !== 0}
		<ReportChart {chart} />
	{/if}

	<Tabs.Root bind:value={tab}>
		<Tabs.List class="flex h-auto flex-wrap">
			<Tabs.Trigger value="items">{m.profit_tab_items()}</Tabs.Trigger>
			<Tabs.Trigger value="categories">{m.profit_tab_categories()}</Tabs.Trigger>
			<Tabs.Trigger value="sellers">{m.profit_tab_sellers()}</Tabs.Trigger>
			{#if r.byBranch.length > 1}
				<Tabs.Trigger value="branches">{m.profit_tab_branches()}</Tabs.Trigger>
			{/if}
			<Tabs.Trigger value="expenses">{m.profit_tab_expenses()}</Tabs.Trigger>
			<Tabs.Trigger value="periods"
				>{r.chart.byDay ? m.profit_tab_days() : m.profit_tab_months()}</Tabs.Trigger
			>
		</Tabs.List>

		<Tabs.Content value="items" class="flex flex-col gap-2 pt-2">
			<p class="text-sm text-muted-foreground">{m.profit_items_hint()}</p>
			<ReportTable
				data={r.byItem}
				columns={itemColumns}
				variant="list"
				fileName={file(m.profit_tab_items())}
				facetKeys={['category']}
				facetLabels={{ category: m.reports_col_category() }}
			/>
		</Tabs.Content>
		<Tabs.Content value="categories" class="pt-2">
			<ReportTable
				data={r.byCategory}
				columns={categoryColumns}
				fileName={file(m.profit_tab_categories())}
			/>
		</Tabs.Content>
		<Tabs.Content value="sellers" class="flex flex-col gap-2 pt-2">
			<p class="text-sm text-muted-foreground">{m.profit_sellers_hint()}</p>
			<ReportTable
				data={r.bySeller}
				columns={sellerColumns}
				fileName={file(m.profit_tab_sellers())}
			/>
		</Tabs.Content>
		{#if r.byBranch.length > 1}
			<Tabs.Content value="branches" class="pt-2">
				<ReportTable
					data={r.byBranch}
					columns={branchColumns}
					fileName={file(m.profit_tab_branches())}
				/>
			</Tabs.Content>
		{/if}
		<Tabs.Content value="expenses" class="flex flex-col gap-4 pt-2">
			{#if r.expenses.length}
				<div class="grid gap-4 lg:grid-cols-2">
					<ReportChart chart={expenseChart} />
					<ReportTable
						data={r.expenses}
						columns={expenseColumns}
						search={false}
						fileName={file(m.profit_tab_expenses())}
					/>
				</div>
			{:else}
				<Notice tone="info">
					{data.tracksExpenses ? m.profit_no_expenses_text() : m.profit_expenses_off()}
				</Notice>
			{/if}
		</Tabs.Content>
		<Tabs.Content value="periods" class="flex flex-col gap-2 pt-2">
			<p class="text-sm text-muted-foreground">{m.profit_periods_hint()}</p>
			<ReportTable
				data={r.periods}
				columns={periodColumns(r.chart.byDay)}
				search={false}
				fileName={file(r.chart.byDay ? m.profit_tab_days() : m.profit_tab_months())}
			/>
		</Tabs.Content>
	</Tabs.Root>
</div>
