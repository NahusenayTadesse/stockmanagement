<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ColumnDef } from '@tanstack/table-core';
	import Copy from '@lucide/svelte/icons/copy';
	import Plus from '@lucide/svelte/icons/plus';
	import Trophy from '@lucide/svelte/icons/trophy';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import PageSection from '@nahu/admin-kit/components/PageSection.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import * as Card from '@nahu/admin-kit/components/ui/card/index.js';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import type { Stat } from '@nahu/admin-kit/components/reports/types';
	import { formatETB } from '@nahu/admin-kit/global';
	import { useKit } from '@nahu/admin-kit/context';
	import DatePresets from '$lib/components/filters/DatePresets.svelte';
	import StatGrid from '../reports/StatGrid.svelte';
	import Target from '$lib/components/commissions/Target.svelte';
	import { ENTRY_KIND_LABELS, rateText } from '$lib/commissionText';
	import { column, dateCell, moneyColumn, statusCell } from '$lib/table';
	import { ethiopianDay } from '$lib/format';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();
	const kit = useKit();
	const kindLabels = ENTRY_KIND_LABELS();

	let copied = $state('');
	async function copy(code: string) {
		try {
			await navigator.clipboard.writeText(code);
			copied = code;
			setTimeout(() => (copied = ''), 1500);
		} catch {
			copied = '';
		}
	}

	const presets = $derived(
		data.state === 'mine'
			? [
					{
						key: 'month',
						label: m.commission_this_month_short(),
						from: data.from,
						to: data.today
					}
				]
			: []
	);

	const tiles = $derived<Stat[]>(
		data.state === 'mine'
			? [
					{
						key: 'owed',
						label: m.my_sales_owed(),
						value: data.row?.owed ?? 0,
						format: 'money',
						group: 'mine',
						tone: (data.row?.owed ?? 0) > 0 ? 'positive' : undefined,
						hint: data.row?.waiting
							? m.commission_waiting_hint({ amount: formatETB(data.row.waiting) })
							: undefined
					},
					{
						key: 'earned',
						label: m.commission_tile_earned(),
						value: data.row?.total ?? 0,
						format: 'money',
						group: 'mine'
					},
					{
						key: 'paid',
						label: m.commission_tile_paid(),
						value: data.row?.paid ?? 0,
						format: 'money',
						group: 'mine'
					}
				]
			: []
	);

	type Entry = Extract<typeof data, { state: 'mine' }>['entries'][number];
	const columns: ColumnDef<Entry>[] = [
		column<Entry>('earnedOn', m.common_date, dateCell),
		column<Entry>('kind', m.commission_col_kind, ({ row }) => kindLabels[row.original.kind]),
		column<Entry>(
			'number',
			m.commission_col_sale,
			({ row }) => row.original.number ?? row.original.month ?? row.original.note ?? ''
		),
		column<Entry>('item', m.sales_record_item, ({ row }) => row.original.item ?? ''),
		column<Entry>('rate', m.commission_col_rate, ({ row }) =>
			row.original.basis ? rateText(row.original) : ''
		),
		moneyColumn<Entry>('amount', m.commission_col_amount),
		column<Entry>('payoutId', m.common_status, ({ row }) =>
			row.original.payoutId
				? statusCell('confirmed', m.commission_paid_status())
				: statusCell('pending', m.commission_unpaid_status())
		)
	];
</script>

<div class="flex flex-col gap-6">
	{#if data.state === 'off'}
		<PageHeader title={m.nav_my_sales()} />
		<Notice tone="info">{m.my_sales_off()}</Notice>
	{:else if data.state === 'none'}
		<PageHeader title={m.nav_my_sales()} />
		<Notice tone="info">{m.my_sales_not_seller()}</Notice>
	{:else}
		<PageHeader
			title={m.my_sales_title({ name: data.me.name })}
			tabTitle={m.nav_my_sales()}
			description={m.my_sales_intro()}
		>
			{#snippet actions()}
				{#if kit.canOpen('/dashboard/sales/new')}
					<Button href={resolve('/dashboard/sales/new')}
						><Plus class="size-4" />{m.sales_record_title()}</Button
					>
				{/if}
			{/snippet}
		</PageHeader>

		<div class="grid gap-4 lg:grid-cols-2">
			<Card.Root>
				<Card.Header>
					<Card.Description>{m.my_sales_month({ month: data.month.name })}</Card.Description>
				</Card.Header>
				<Card.Content class="flex flex-col gap-2">
					<Target sales={data.month.sales} target={data.me.monthlyTarget} large />
					<p class="text-sm text-muted-foreground">
						{m.commission_count_hint({ count: data.month.count })}
					</p>
				</Card.Content>
			</Card.Root>
			<Card.Root>
				<Card.Header>
					<Card.Description class="flex items-center gap-2"
						><Trophy class="size-4" />{m.commission_bonuses_title()}</Card.Description
					>
				</Card.Header>
				<Card.Content class="flex flex-col gap-1 text-sm">
					{#if data.month.bonus}
						<p class="text-lg font-semibold">
							{m.my_sales_bonus_reached({ amount: formatETB(data.month.bonus) })}
						</p>
					{/if}
					{#if data.month.next}
						<p>
							{m.my_sales_bonus_next({
								amount: formatETB(data.month.next.toGo),
								bonus: data.month.next.tier.bonusAmount
									? formatETB(data.month.next.tier.bonusAmount)
									: m.commission_tier_percent({ percent: data.month.next.tier.bonusPercent ?? 0 })
							})}
						</p>
					{:else if !data.month.bonus}
						<p class="text-muted-foreground">{m.commission_no_tiers()}</p>
					{/if}
				</Card.Content>
			</Card.Root>
		</div>

		{#if data.codes.length}
			<Card.Root>
				<Card.Header>
					<Card.Title>{m.my_sales_codes()}</Card.Title>
					<Card.Description>{m.my_sales_codes_hint()}</Card.Description>
				</Card.Header>
				<Card.Content class="flex flex-wrap gap-3">
					{#each data.codes as c (c.id)}
						<button
							type="button"
							class="flex items-center gap-3 rounded-lg border px-4 py-3 text-start hover:bg-muted"
							onclick={() => copy(c.code)}
							aria-label={m.commission_copy_code({ code: c.code })}
						>
							<span class="font-mono text-xl font-semibold">{c.code}</span>
							<span class="text-xs text-muted-foreground">
								{c.discountPercent
									? m.commission_sale_code_off({ percent: c.discountPercent })
									: ''}
								{copied === c.code ? m.commission_copied() : ''}
							</span>
							<Copy class="size-4 text-muted-foreground" />
						</button>
					{/each}
				</Card.Content>
			</Card.Root>
		{/if}

		<DatePresets {presets} from={data.from} to={data.to} />
		<p class="-mt-4 text-sm text-muted-foreground">
			{m.commission_period({ from: ethiopianDay(data.from), to: ethiopianDay(data.to) })}
		</p>
		<StatGrid stats={tiles} columns={3} />

		<PageSection title={m.commission_entries_title()}>
			{#if data.entries.length}
				<DataTable
					data={data.entries}
					{columns}
					variant="list"
					fileName={m.nav_my_sales()}
					rowClass={(r) => (r.amount < 0 ? 'text-destructive' : null)}
				/>
			{:else}
				<p class="text-sm text-muted-foreground">{m.commission_no_entries()}</p>
			{/if}
		</PageSection>
	{/if}
</div>
