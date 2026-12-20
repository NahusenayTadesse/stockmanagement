<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ColumnDef } from '@tanstack/table-core';
	import HandCoins from '@lucide/svelte/icons/hand-coins';
	import PencilLine from '@lucide/svelte/icons/pencil-line';
	import Pencil from '@lucide/svelte/icons/pencil';
	import TicketPercent from '@lucide/svelte/icons/ticket-percent';
	import Percent from '@lucide/svelte/icons/percent';
	import Trophy from '@lucide/svelte/icons/trophy';
	import Phone from '@lucide/svelte/icons/phone';
	import Copy from '@lucide/svelte/icons/copy';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import PageSection from '@nahu/admin-kit/components/PageSection.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import ConfirmAction from '@nahu/admin-kit/components/ConfirmAction.svelte';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import * as Card from '@nahu/admin-kit/components/ui/card/index.js';
	import { Badge } from '@nahu/admin-kit/components/ui/badge/index.js';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import type { Stat } from '@nahu/admin-kit/components/reports/types';
	import { formatETB } from '@nahu/admin-kit/global';
	import { useKit } from '@nahu/admin-kit/context';
	import DatePresets from '$lib/components/filters/DatePresets.svelte';
	import StatGrid from '../../../reports/StatGrid.svelte';
	import PayDialog from '$lib/components/commissions/PayDialog.svelte';
	import AdjustDialog from '$lib/components/commissions/AdjustDialog.svelte';
	import PersonDialog from '$lib/components/commissions/PersonDialog.svelte';
	import CodeDialog from '$lib/components/commissions/CodeDialog.svelte';
	import RuleDialog, { type RuleSeed } from '$lib/components/commissions/RuleDialog.svelte';
	import TierDialog from '$lib/components/commissions/TierDialog.svelte';
	import Target from '$lib/components/commissions/Target.svelte';
	import { ENTRY_KIND_LABELS, rateText, ruleWhat, tierText } from '$lib/commissionText';
	import { column, dateCell, moneyColumn, statusCell } from '$lib/table';
	import { ethiopianDay } from '$lib/format';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();
	const kit = useKit();

	const p = $derived(data.person);
	const row = $derived(data.row);
	const kindLabels = ENTRY_KIND_LABELS();

	let payOpen = $state(false);
	let adjustOpen = $state(false);
	let editOpen = $state(false);
	let codeOpen = $state(false);
	let codeSeed = $state<Record<string, unknown>>({});
	let ruleOpen = $state(false);
	let ruleSeed = $state<RuleSeed>({});
	let tierOpen = $state(false);
	let tierSeed = $state<Record<string, unknown>>({});
	let copied = $state('');

	function newCode() {
		codeSeed = { salesPersonId: p.id };
		codeOpen = true;
	}
	function newRule() {
		ruleSeed = { salesPersonId: p.id, validFrom: data.today };
		ruleOpen = true;
	}
	function newTier() {
		tierSeed = { salesPersonId: p.id };
		tierOpen = true;
	}

	async function copy(code: string) {
		try {
			await navigator.clipboard.writeText(code);
			copied = code;
			setTimeout(() => (copied = ''), 1500);
		} catch {
			copied = '';
		}
	}

	const tiles = $derived<Stat[]>([
		{
			key: 'owed',
			label: m.commission_tile_owed(),
			value: row?.owed ?? 0,
			format: 'money',
			group: 'person',
			tone: (row?.owed ?? 0) > 0 ? 'warning' : undefined,
			hint: row?.waiting
				? m.commission_waiting_hint({ amount: formatETB(row.waiting) })
				: m.commission_tile_owed_hint()
		},
		{
			key: 'sales',
			label: m.commission_tile_sales(),
			value: row?.sales ?? 0,
			format: 'money',
			group: 'person',
			hint: m.commission_count_hint({ count: row?.count ?? 0 })
		},
		{
			key: 'earned',
			label: m.commission_tile_earned(),
			value: row?.total ?? 0,
			format: 'money',
			group: 'person',
			tone: 'positive',
			hint:
				row && (row.takenBack || row.bonus || row.adjustments)
					? m.commission_earned_hint({
							sales: formatETB(row.earned),
							back: formatETB(-row.takenBack),
							bonus: formatETB(row.bonus),
							adjust: formatETB(row.adjustments)
						})
					: undefined
		},
		{
			key: 'paid',
			label: m.commission_tile_paid(),
			value: row?.paid ?? 0,
			format: 'money',
			group: 'person'
		}
	]);

	type Entry = (typeof data.entries)[number];
	const entryColumns: ColumnDef<Entry>[] = [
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
		moneyColumn<Entry>('sales', m.commission_col_sales),
		moneyColumn<Entry>('amount', m.commission_col_amount),
		column<Entry>('payoutId', m.common_status, ({ row }) =>
			row.original.payoutId
				? statusCell('confirmed', m.commission_paid_status())
				: statusCell('pending', m.commission_unpaid_status())
		)
	];

	type Payment = (typeof data.payments)[number];
	const paymentColumns: ColumnDef<Payment>[] = [
		column<Payment>('occurredOn', m.common_date, dateCell),
		moneyColumn<Payment>('amount', m.commission_col_paid_out),
		column<Payment>('method', m.tax_paid_from, (i) => i.getValue() ?? ''),
		column<Payment>('reference', m.sales_tx_reference, (i) => i.getValue() ?? ''),
		column<Payment>('status', m.common_status, ({ row }) =>
			row.original.status === 'void'
				? statusCell('cancelled', m.sales_tx_status_void())
				: statusCell('confirmed', m.commission_paid_status())
		)
	];

	const href = (from: string, to: string) =>
		`${resolve('/dashboard/commissions/people/[id]', { id: String(p.id) })}?from=${from}&to=${to}`;
	const reportHref = $derived(
		`${resolve('/dashboard/reports/sales-people')}?person=${p.id}&from=${data.from}&to=${data.to}`
	);
	const tiers = $derived(data.ownTiers.length ? data.ownTiers : data.generalTiers);
</script>

<div class="flex flex-col gap-6">
	<PageHeader
		title={p.name}
		tabTitle={p.name}
		description={[
			p.userId ? m.commission_person_staff() : m.commission_person_outside(),
			p.phone,
			p.isActive ? null : m.common_inactive()
		]
			.filter(Boolean)
			.join(' · ')}
	>
		{#snippet actions()}
			{#if data.canPay && row && row.owed > 0}
				<Button onclick={() => (payOpen = true)}
					><HandCoins class="size-4" />{m.commission_pay_amount({
						amount: formatETB(row.owed)
					})}</Button
				>
			{/if}
			{#if p.phone}
				<Button href="tel:{p.phone}" variant="outline"
					><Phone class="size-4" />{m.commission_call()}</Button
				>
			{/if}
			{#if data.canManage}
				<Button variant="outline" onclick={() => (editOpen = true)}
					><Pencil class="size-4" />{m.common_edit()}</Button
				>
				<Button variant="outline" onclick={newCode}
					><TicketPercent class="size-4" />{m.commission_code_new()}</Button
				>
				<Button variant="outline" onclick={newRule}
					><Percent class="size-4" />{m.commission_set_their_rate()}</Button
				>
			{/if}
			{#if data.canPay}
				<Button variant="outline" onclick={() => (adjustOpen = true)}
					><PencilLine class="size-4" />{m.commission_adjust()}</Button
				>
			{/if}
			{#if kit.canOpen('/dashboard/reports/sales-people')}
				<Button href={reportHref} variant="outline"
					><Trophy class="size-4" />{m.commission_see_sales()}</Button
				>
			{/if}
			<Button href={resolve('/dashboard/commissions/people')} variant="ghost"
				><ArrowLeft class="size-4" />{m.nav_sales_people()}</Button
			>
		{/snippet}
	</PageHeader>

	<div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
		<Card.Root>
			<Card.Header>
				<Card.Description>{m.commission_this_month()}</Card.Description>
			</Card.Header>
			<Card.Content>
				<Target sales={p.monthSales} target={p.monthlyTarget} large />
				<p class="mt-2 text-sm text-muted-foreground">
					{m.commission_count_hint({ count: p.monthCount })}
				</p>
				{#if !p.monthlyTarget && data.canManage}
					<Button variant="link" class="mt-1 px-0" onclick={() => (editOpen = true)}
						>{m.commission_set_target()}</Button
					>
				{/if}
			</Card.Content>
		</Card.Root>
		<StatGrid stats={tiles} columns={2} />
	</div>

	<DatePresets presets={data.presets} from={data.from} to={data.to} {href} />
	<p class="-mt-4 text-sm text-muted-foreground">
		{m.commission_period({ from: ethiopianDay(data.from), to: ethiopianDay(data.to) })}
	</p>

	<div class="grid gap-6 lg:grid-cols-2">
		<!-- Codes -->
		<Card.Root>
			<Card.Header class="flex flex-row items-center justify-between gap-2">
				<Card.Title class="flex items-center gap-2"
					><TicketPercent class="size-5" />{m.nav_promo_codes()}</Card.Title
				>
				{#if data.canManage}
					<Button size="sm" variant="outline" onclick={newCode}>{m.commission_add()}</Button>
				{/if}
			</Card.Header>
			<Card.Content>
				{#if data.codes.length}
					<ul class="flex flex-col divide-y">
						{#each data.codes as c (c.id)}
							<li class="flex flex-wrap items-center justify-between gap-2 py-2">
								<div class="flex flex-col">
									<span class="flex items-center gap-2 font-mono text-base font-semibold">
										{c.code}
										{#if !c.isActive}<Badge variant="secondary">{m.common_inactive()}</Badge>{/if}
									</span>
									<span class="text-xs text-muted-foreground">
										{[
											c.discountPercent
												? m.commission_sale_code_off({ percent: c.discountPercent })
												: m.commission_code_no_discount(),
											m.commission_code_used({ count: c.uses })
										].join(' · ')}
									</span>
								</div>
								<div class="flex gap-1">
									<Button
										size="sm"
										variant="ghost"
										aria-label={m.commission_copy_code({ code: c.code })}
										onclick={() => copy(c.code)}
										><Copy class="size-4" />{copied === c.code ? m.commission_copied() : ''}</Button
									>
									{#if data.canManage}
										<Button
											size="sm"
											variant="ghost"
											aria-label={m.common_edit()}
											onclick={() => {
												codeSeed = { ...c };
												codeOpen = true;
											}}><Pencil class="size-4" /></Button
										>
									{/if}
								</div>
							</li>
						{/each}
					</ul>
				{:else}
					<p class="text-sm text-muted-foreground">{m.commission_no_codes()}</p>
				{/if}
			</Card.Content>
		</Card.Root>

		<!-- Rates -->
		<Card.Root>
			<Card.Header class="flex flex-row items-center justify-between gap-2">
				<Card.Title class="flex items-center gap-2"
					><Percent class="size-5" />{m.commission_their_rates()}</Card.Title
				>
				{#if data.canManage}
					<Button size="sm" variant="outline" onclick={newRule}>{m.commission_add()}</Button>
				{/if}
			</Card.Header>
			<Card.Content class="flex flex-col gap-3">
				{#if data.ownRules.length}
					<ul class="flex flex-col divide-y">
						{#each data.ownRules as r (r.id)}
							<li class="flex flex-wrap items-center justify-between gap-2 py-2">
								<div class="flex flex-col {r.isActive ? '' : 'opacity-60'}">
									<span class="font-medium">{rateText(r)}</span>
									<span class="text-xs text-muted-foreground">
										{[
											ruleWhat(r),
											r.validFrom
												? m.commission_from_day({ day: ethiopianDay(r.validFrom) })
												: null,
											r.validTo ? m.commission_to_day({ day: ethiopianDay(r.validTo) }) : null
										]
											.filter(Boolean)
											.join(' · ')}
									</span>
								</div>
								{#if data.canManage}
									<div class="flex gap-1">
										<Button
											size="sm"
											variant="ghost"
											aria-label={m.common_edit()}
											onclick={() => {
												ruleSeed = r;
												ruleOpen = true;
											}}><Pencil class="size-4" /></Button
										>
										<ConfirmAction
											action="?/removeCommissionRule"
											label=""
											icon={Trash2}
											variant="ghost"
											title={m.commission_remove_rule()}
											confirmLabel={m.commission_remove()}
											fields={{ id: r.id }}
										/>
									</div>
								{/if}
							</li>
						{/each}
					</ul>
				{/if}
				{#if data.generalRules.length}
					<div class="rounded-md bg-muted/40 p-3 text-sm">
						<p class="font-medium">
							{data.ownRules.length ? m.commission_general_else() : m.commission_general_applies()}
						</p>
						<ul class="mt-1 list-disc ps-5 text-muted-foreground">
							{#each data.generalRules.slice(0, 5) as r (r.id)}
								<li>{ruleWhat(r)}: {rateText(r)}</li>
							{/each}
						</ul>
					</div>
				{:else if !data.ownRules.length}
					<Notice tone="warning">{m.commission_no_rate_for_them()}</Notice>
				{/if}
			</Card.Content>
		</Card.Root>
	</div>

	<!-- Monthly bonus -->
	<PageSection title={m.commission_bonuses_title()} hint={m.commission_bonuses_person_hint()}>
		<div class="flex flex-col gap-2">
			{#if tiers.length}
				<ul class="flex flex-col gap-1 text-sm">
					{#each tiers as t (t.id)}
						<li class="flex flex-wrap items-center justify-between gap-2">
							<span>{tierText(t)}</span>
							{#if data.canManage && t.salesPersonId === p.id}
								<Button
									size="sm"
									variant="ghost"
									aria-label={m.common_edit()}
									onclick={() => {
										tierSeed = t;
										tierOpen = true;
									}}><Pencil class="size-4" /></Button
								>
							{/if}
						</li>
					{/each}
				</ul>
				{#if !data.ownTiers.length}
					<p class="text-xs text-muted-foreground">{m.commission_tiers_general()}</p>
				{/if}
			{:else}
				<p class="text-sm text-muted-foreground">{m.commission_no_tiers()}</p>
			{/if}
			{#if data.canManage}
				<Button size="sm" variant="outline" class="self-start" onclick={newTier}
					><Trophy class="size-4" />{m.commission_tier_new_for({ name: p.name })}</Button
				>
			{/if}
			{#if data.bonuses.length}
				<ul class="mt-2 flex flex-col gap-1 text-sm">
					{#each data.bonuses as b (b.month)}
						<li>
							{m.commission_bonus_line({
								month: b.monthName,
								sales: formatETB(b.sales),
								bonus: formatETB(b.earned)
							})}
							{#if !b.ended}<Badge variant="secondary">{m.commission_bonus_so_far()}</Badge>{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	</PageSection>

	<PageSection title={m.commission_entries_title()}>
		{#if data.entries.length}
			<DataTable
				data={data.entries}
				columns={entryColumns}
				variant="list"
				fileName={m.commission_entries_file({ name: p.name })}
				facetKeys={['kind']}
				facetValueLabels={{ kind: kindLabels }}
				rowHref={(r) =>
					r.saleId ? resolve('/dashboard/stock/documents/[id]', { id: String(r.saleId) }) : null}
				rowClass={(r) => (r.amount < 0 ? 'text-destructive' : null)}
			/>
		{:else}
			<p class="text-sm text-muted-foreground">{m.commission_no_entries()}</p>
		{/if}
	</PageSection>

	{#if data.payments.length}
		<PageSection title={m.commission_payments_title()}>
			<DataTable
				data={data.payments}
				columns={paymentColumns}
				variant="compact"
				rowHref={(r) => resolve('/dashboard/transactions/[id]', { id: String(r.id) })}
				rowClass={(r) => (r.status === 'void' ? 'line-through opacity-60' : null)}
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
		person={row ? { id: p.id, name: p.name, owed: row.owed, waiting: row.waiting } : null}
	/>
	<AdjustDialog bind:open={adjustOpen} form={data.forms.adjust} today={data.today} person={p} />
{/if}
{#if data.canManage}
	<PersonDialog
		bind:open={editOpen}
		form={data.forms.person}
		staff={data.staff}
		allowStaff={data.settings.staff || Boolean(p.userId)}
		allowOutsiders={data.settings.outsiders || !p.userId}
		seed={{
			id: p.id,
			userId: p.userId ?? '',
			name: p.name,
			phone: p.phone ?? '',
			monthlyTarget: p.monthlyTarget,
			tin: p.tin ?? '',
			note: p.note ?? '',
			isActive: p.isActive
		}}
	/>
	<CodeDialog
		bind:open={codeOpen}
		form={data.forms.code}
		people={data.people}
		seed={codeSeed}
		lockPerson
	/>
	<RuleDialog
		bind:open={ruleOpen}
		form={data.forms.rule}
		people={data.people}
		items={data.items}
		categories={data.categories}
		seed={ruleSeed}
		lockPerson
	/>
	<TierDialog
		bind:open={tierOpen}
		form={data.forms.tier}
		people={data.people}
		seed={tierSeed}
		lockPerson
	/>
{/if}
