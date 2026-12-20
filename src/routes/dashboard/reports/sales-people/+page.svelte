<script lang="ts">
	import { resolve } from '$app/paths';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import type { ColumnDef } from '@tanstack/table-core';
	import Trophy from '@lucide/svelte/icons/trophy';
	import Medal from '@lucide/svelte/icons/medal';
	import HandCoins from '@lucide/svelte/icons/hand-coins';
	import UserStar from '@lucide/svelte/icons/user-star';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import ReportChart from '@nahu/admin-kit/components/reports/ReportChart.svelte';
	import type { ReportChartData, Stat } from '@nahu/admin-kit/components/reports/types';
	import * as Card from '@nahu/admin-kit/components/ui/card/index.js';
	import * as Tabs from '@nahu/admin-kit/components/ui/tabs/index.js';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { formatETB } from '@nahu/admin-kit/global';
	import { useKit } from '@nahu/admin-kit/context';
	import DatePresets from '$lib/components/filters/DatePresets.svelte';
	import FilterSelect from '$lib/components/filters/FilterSelect.svelte';
	import ReportFilterBar from '../ReportFilterBar.svelte';
	import StatGrid from '../StatGrid.svelte';
	import { column, moneyColumn, percentColumn } from '$lib/table';
	import { ethiopianDay } from '$lib/format';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();
	const kit = useKit();

	const r = $derived(data.report);
	type Person = (typeof r.people)[number];
	type Code = (typeof r.codes)[number];
	let tab = $state('people');

	const KIND = $derived<Record<string, string>>({
		staff: m.commission_person_staff(),
		outside: m.commission_person_outside(),
		none: m.commission_kind_none()
	});

	const podium = $derived(r.people.slice(0, 3));

	const tiles = $derived<Stat[]>([
		{
			key: 'sales',
			label: m.top_tile_sales(),
			value: r.totals.sales,
			format: 'money',
			group: 'sellers'
		},
		{
			key: 'count',
			label: m.top_tile_count(),
			value: r.totals.count,
			format: 'count',
			group: 'sellers'
		},
		...(data.commissions
			? [
					{
						key: 'credited',
						label: m.top_tile_credited(),
						value: r.totals.credited,
						format: 'money' as const,
						group: 'sellers',
						hint: m.top_tile_credited_hint()
					},
					{
						key: 'commission',
						label: m.top_tile_commission(),
						value: r.totals.commission,
						format: 'money' as const,
						group: 'sellers'
					}
				]
			: [])
	]);

	const columns = $derived<ColumnDef<Person>[]>([
		column<Person>('rank', m.top_col_rank),
		column<Person>('name', m.commission_sale_person),
		...(data.commissions
			? [column<Person>('kind', m.commission_person_kind, ({ row }) => KIND[row.original.kind])]
			: []),
		moneyColumn<Person>('sales', m.commission_col_sales),
		column<Person>('count', m.commission_col_count),
		moneyColumn<Person>('average', m.top_col_average),
		...(data.canSeeProfit
			? [
					moneyColumn<Person>('profit', m.top_col_profit),
					percentColumn<Person>('margin', m.top_col_margin)
				]
			: []),
		moneyColumn<Person>('discounts', m.top_col_discounts),
		moneyColumn<Person>('returned', m.top_col_returned),
		percentColumn<Person>('returnRate', m.top_col_return_rate),
		...(data.commissions ? [moneyColumn<Person>('commission', m.commission_col_earned)] : [])
	]);

	const codeColumns: ColumnDef<Code>[] = [
		column<Code>('code', m.commission_sale_code),
		column<Code>('person', m.commission_code_whose),
		column<Code>('uses', m.commission_col_uses),
		moneyColumn<Code>('sales', m.commission_col_sales),
		moneyColumn<Code>('discounts', m.top_col_discounts)
	];

	const chart = $derived<ReportChartData>({
		key: 'top-sellers',
		title: m.top_chart_title(),
		group: 'sellers',
		kind: 'line',
		money: true,
		labels: r.chart.labels,
		series: r.chart.series
	});

	function href(from: string, to: string) {
		const params = new SvelteURLSearchParams({ from, to });
		const f = data.filter;
		if (data.branchId) params.set('branch', String(data.branchId));
		if (f.seller) params.set('seller', f.seller);
		if (f.categoryId) params.set('category', String(f.categoryId));
		if (f.kind) params.set('kind', f.kind);
		if (f.promoCodeId) params.set('code', String(f.promoCodeId));
		return `${resolve('/dashboard/reports/sales-people')}?${params}`;
	}

	const personHref = (p: Person) =>
		p.personId && kit.canOpen('/dashboard/commissions/people')
			? resolve('/dashboard/commissions/people/[id]', { id: String(p.personId) })
			: null;
	const MEDAL = ['text-amber-500', 'text-slate-400', 'text-orange-700'];
</script>

<div class="flex flex-col gap-6">
	<PageHeader title={m.nav_top_sellers()} description={m.top_intro()}>
		{#snippet actions()}
			{#if kit.canOpen('/dashboard/commissions')}
				<Button href={resolve('/dashboard/commissions')} variant="outline"
					><HandCoins class="size-4" />{m.nav_commission()}</Button
				>
			{/if}
			{#if kit.canOpen('/dashboard/commissions/people')}
				<Button href={resolve('/dashboard/commissions/people')} variant="outline"
					><UserStar class="size-4" />{m.nav_sales_people()}</Button
				>
			{/if}
		{/snippet}
	</PageHeader>

	<ReportFilterBar branches={data.branches} branchId={data.branchId} from={data.from} to={data.to}>
		<FilterSelect
			name="seller"
			label={m.commission_sale_person()}
			value={data.filter.seller ?? ''}
			options={data.sellers}
			anyLabel={m.top_everyone()}
		/>
		{#if data.commissions}
			<FilterSelect
				name="kind"
				label={m.commission_person_kind()}
				value={data.filter.kind ?? ''}
				options={[
					{ value: 'staff', name: m.commission_person_staff() },
					{ value: 'outside', name: m.commission_person_outside() },
					{ value: 'none', name: m.commission_kind_none() }
				]}
				anyLabel={m.common_any()}
			/>
			{#if data.codes.length}
				<FilterSelect
					name="code"
					label={m.commission_sale_code()}
					value={data.filter.promoCodeId ?? 0}
					options={data.codes}
					anyLabel={m.common_any()}
					anyValue={0}
				/>
			{/if}
		{/if}
		{#if data.categories.length}
			<FilterSelect
				name="category"
				label={m.commission_col_category()}
				value={data.filter.categoryId ?? 0}
				options={data.categories}
				anyLabel={m.common_any()}
				anyValue={0}
			/>
		{/if}
		{#snippet after()}
			<DatePresets presets={data.presets} from={data.from} to={data.to} {href} />
		{/snippet}
	</ReportFilterBar>

	<p class="-mt-2 text-sm text-muted-foreground">
		{m.commission_period({ from: ethiopianDay(data.from), to: ethiopianDay(data.to) })}
	</p>

	{#if !r.people.length}
		<Notice tone="info">{m.top_empty()}</Notice>
	{:else}
		<!-- The top three, big enough to read across a shop. -->
		<div class="grid gap-4 sm:grid-cols-3">
			{#each podium as p, i (p.key)}
				{@const link = personHref(p)}
				<Card.Root class={i === 0 ? 'border-amber-400/70' : ''}>
					<Card.Header class="pb-2">
						<Card.Description class="flex items-center gap-2">
							{#if i === 0}<Trophy class="size-5 {MEDAL[i]}" />{:else}<Medal
									class="size-5 {MEDAL[i]}"
								/>{/if}
							{m.top_place({ place: i + 1 })}
						</Card.Description>
						<Card.Title class="text-xl">
							{#if link && p.personId}<a
									href={resolve('/dashboard/commissions/people/[id]', { id: String(p.personId) })}
									class="hover:underline">{p.name}</a
								>{:else}{p.name}{/if}
						</Card.Title>
					</Card.Header>
					<Card.Content class="flex flex-col gap-1">
						<span class="text-2xl font-semibold tabular-nums">{formatETB(p.sales)}</span>
						<span class="text-sm text-muted-foreground">
							{m.commission_count_hint({ count: p.count })}
							{#if data.commissions && p.commission}· {m.top_earned({
									amount: formatETB(p.commission)
								})}{/if}
						</span>
					</Card.Content>
				</Card.Root>
			{/each}
		</div>

		<StatGrid stats={tiles} />

		{#if r.chart.series.length && r.chart.labels.length > 1}
			<ReportChart {chart} />
		{/if}

		<Tabs.Root bind:value={tab}>
			<Tabs.List>
				<Tabs.Trigger value="people">{m.top_tab_people()}</Tabs.Trigger>
				{#if data.commissions && r.codes.length}
					<Tabs.Trigger value="codes">{m.nav_promo_codes()}</Tabs.Trigger>
				{/if}
			</Tabs.List>
			<Tabs.Content value="people">
				<DataTable
					data={r.people}
					{columns}
					variant="list"
					rowNumbers={false}
					fileName={m.top_file({ from: data.from, to: data.to })}
					facetKeys={data.commissions ? ['kind'] : []}
					facetValueLabels={{ kind: KIND }}
					getRowId={(row) => row.key}
					rowHref={personHref}
				/>
			</Tabs.Content>
			<Tabs.Content value="codes">
				<DataTable data={r.codes} columns={codeColumns} variant="compact" />
			</Tabs.Content>
		</Tabs.Root>
	{/if}
</div>
