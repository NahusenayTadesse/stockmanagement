<script lang="ts">
	import type { ColumnDef } from '@tanstack/table-core';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import Trophy from '@lucide/svelte/icons/trophy';
	import HandCoins from '@lucide/svelte/icons/hand-coins';
	import UserStar from '@lucide/svelte/icons/user-star';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import PageSection from '@nahu/admin-kit/components/PageSection.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import ConfirmAction from '@nahu/admin-kit/components/ConfirmAction.svelte';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { renderSnippet } from '@nahu/admin-kit/components/ui/data-table/index.js';
	import { useKit } from '@nahu/admin-kit/context';
	import RuleDialog, { type RuleSeed } from '$lib/components/commissions/RuleDialog.svelte';
	import TierDialog from '$lib/components/commissions/TierDialog.svelte';
	import { rateText, ruleWhat, ruleWho, tierText } from '$lib/commissionText';
	import SettingsForm from '$lib/components/commissions/SettingsForm.svelte';
	import { activeCell, column } from '$lib/table';
	import { ethiopianDay } from '$lib/format';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();
	const kit = useKit();

	let ruleOpen = $state(false);
	let ruleSeed = $state<RuleSeed>({});
	let tierOpen = $state(false);
	let tierSeed = $state<Record<string, unknown>>({});

	const rows = $derived(
		data.rules.map((r) => ({
			...r,
			who: ruleWho(r),
			what: ruleWhat(r),
			how: rateText(r),
			status: r.isActive
		}))
	);
	type Row = (typeof rows)[number];

	const columns: ColumnDef<Row>[] = [
		column<Row>('what', m.commission_rule_what),
		column<Row>('who', m.commission_rule_who),
		column<Row>('how', m.commission_col_rate),
		column<Row>(
			'validFrom',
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
		column<Row>('note', m.common_note, (i) => i.getValue() ?? ''),
		column<Row>('status', m.common_status, ({ row }) => activeCell(row.original.isActive)),
		{
			id: 'actions',
			header: '',
			enableSorting: false,
			cell: ({ row }) => renderSnippet(ruleActions, row.original)
		}
	];

	const links = $derived(
		[
			{ url: '/dashboard/commissions', label: m.nav_commission(), icon: HandCoins },
			{ url: '/dashboard/commissions/people', label: m.nav_sales_people(), icon: UserStar }
		].filter((l) => kit.canOpen(l.url))
	);
</script>

{#snippet ruleActions(row: Row)}
	{#if data.canManage}
		<div class="flex justify-end gap-1">
			<Button
				size="sm"
				variant="ghost"
				aria-label={m.common_edit()}
				onclick={() => {
					ruleSeed = row;
					ruleOpen = true;
				}}><Pencil class="size-4" /></Button
			>
			<ConfirmAction
				action="?/removeCommissionRule"
				label=""
				icon={Trash2}
				variant="ghost"
				title={m.commission_remove_rule()}
				description={m.commission_remove_rule_hint()}
				confirmLabel={m.commission_remove()}
				fields={{ id: row.id }}
			/>
		</div>
	{/if}
{/snippet}

<div class="flex flex-col gap-6">
	<PageHeader title={m.nav_commission_rates()} description={m.commission_rates_intro()}>
		{#snippet actions()}
			{#if data.canManage}
				<Button
					onclick={() => {
						ruleSeed = { validFrom: data.today };
						ruleOpen = true;
					}}><Plus class="size-4" />{m.commission_rule_new()}</Button
				>
			{/if}
			{#each links as l (l.url)}
				<Button href={l.url} variant="outline"><l.icon class="size-4" />{l.label}</Button>
			{/each}
		{/snippet}
	</PageHeader>

	<Notice tone="info" title={m.commission_how_title()}>
		<ol class="list-decimal ps-5 text-sm">
			<li>{m.commission_how_1()}</li>
			<li>{m.commission_how_2()}</li>
			<li>{m.commission_how_3()}</li>
		</ol>
	</Notice>

	{#if rows.length}
		<DataTable
			data={rows}
			{columns}
			variant="list"
			fileName={m.nav_commission_rates()}
			facetKeys={['who', 'how']}
			getRowId={(row) => String(row.id)}
			rowClass={(row) => (row.isActive ? null : 'opacity-60')}
		/>
	{:else}
		<Notice tone="warning" title={m.commission_no_rates_title()}>
			{m.commission_rates_empty()}
			{#snippet actions()}
				{#if data.canManage}
					<Button
						size="sm"
						onclick={() => {
							ruleSeed = { basis: 'sale', rate: 2, validFrom: data.today };
							ruleOpen = true;
						}}><Plus class="size-4" />{m.commission_rates_start()}</Button
					>
				{/if}
			{/snippet}
		</Notice>
	{/if}

	<PageSection title={m.commission_bonuses_title()} hint={m.commission_bonuses_rates_hint()}>
		<div class="flex flex-col gap-2">
			{#if data.tiers.length}
				<ul class="flex flex-col divide-y rounded-md border">
					{#each data.tiers as t (t.id)}
						<li
							class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 {t.isActive
								? ''
								: 'opacity-60'}"
						>
							<span class="flex flex-col">
								<span class="text-sm font-medium">{tierText(t)}</span>
								<span class="text-xs text-muted-foreground">{ruleWho(t)}</span>
							</span>
							{#if data.canManage}
								<span class="flex gap-1">
									<Button
										size="sm"
										variant="ghost"
										aria-label={m.common_edit()}
										onclick={() => {
											tierSeed = t;
											tierOpen = true;
										}}><Pencil class="size-4" /></Button
									>
									<ConfirmAction
										action="?/removeTier"
										label=""
										icon={Trash2}
										variant="ghost"
										title={m.commission_remove_tier()}
										confirmLabel={m.commission_remove()}
										fields={{ id: t.id }}
									/>
								</span>
							{/if}
						</li>
					{/each}
				</ul>
			{:else}
				<p class="text-sm text-muted-foreground">{m.commission_no_tiers()}</p>
			{/if}
			{#if data.canManage}
				<Button
					variant="outline"
					class="self-start"
					onclick={() => {
						tierSeed = {};
						tierOpen = true;
					}}><Trophy class="size-4" />{m.commission_tier_new()}</Button
				>
			{/if}
		</div>
	</PageSection>

	<section id="settings" class="scroll-mt-20">
		<SettingsForm
			data={data.settingsForm}
			canManage={data.canManage}
			credit={data.credit}
			sms={data.sms}
		/>
	</section>
</div>

{#if data.canManage}
	<RuleDialog
		bind:open={ruleOpen}
		form={data.forms.rule}
		people={data.people}
		items={data.items}
		categories={data.categories}
		seed={ruleSeed}
	/>
	<TierDialog bind:open={tierOpen} form={data.forms.tier} people={data.people} seed={tierSeed} />
{/if}
