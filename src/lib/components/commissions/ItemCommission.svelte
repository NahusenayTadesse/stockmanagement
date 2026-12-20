<script lang="ts">
	import type { SuperValidated } from 'sveltekit-superforms';
	import Plus from '@lucide/svelte/icons/plus';
	import Pencil from '@lucide/svelte/icons/pencil';
	import Trash2 from '@lucide/svelte/icons/trash-2';
	import ConfirmAction from '@nahu/admin-kit/components/ConfirmAction.svelte';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import RuleDialog, { type RuleSeed } from './RuleDialog.svelte';
	import { rateText, ruleWhat, ruleWho } from '$lib/commissionText';
	import { ethiopianDay } from '$lib/format';
	import type { RuleRow } from '$lib/commissions';
	import { m } from '$lib/paraglide/messages.js';

	type Rule = RuleRow & {
		person: string | null;
		item: string | null;
		category: string | null;
		isActive: boolean;
		note: string | null;
	};

	/**
	 * What one item earns sales people: its own rates (for everyone or one person), and otherwise
	 * the rate of its category or of everything. Set right here, on the item.
	 */
	let {
		item,
		unit,
		commission
	}: {
		item: { id: number; categoryId: number | null };
		unit: string | null;
		commission: {
			rules: Rule[];
			general: Rule[];
			people: { value: number; name: string }[];
			form: SuperValidated<Record<string, unknown>>;
			canManage: boolean;
		};
	} = $props();

	let open = $state(false);
	let seed = $state<RuleSeed>({});

	/** Where the item has no rate of its own: its category's, else everything's. */
	const fallback = $derived(
		commission.general.filter((r) => r.categoryId === null || r.categoryId === item.categoryId)
	);
</script>

<div class="flex flex-col gap-3">
	{#if commission.rules.length}
		<ul class="flex flex-col divide-y rounded-md border">
			{#each commission.rules as r (r.id)}
				<li
					class="flex flex-wrap items-center justify-between gap-2 px-3 py-2 {r.isActive
						? ''
						: 'opacity-60'}"
				>
					<span class="flex flex-col">
						<span class="font-medium">{rateText(r, unit)}</span>
						<span class="text-xs text-muted-foreground">
							{[
								ruleWho(r),
								r.validFrom ? m.commission_from_day({ day: ethiopianDay(r.validFrom) }) : null,
								r.validTo ? m.commission_to_day({ day: ethiopianDay(r.validTo) }) : null
							]
								.filter(Boolean)
								.join(' · ')}
						</span>
					</span>
					{#if commission.canManage}
						<span class="flex gap-1">
							<Button
								size="sm"
								variant="ghost"
								aria-label={m.common_edit()}
								onclick={() => {
									seed = r;
									open = true;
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
						</span>
					{/if}
				</li>
			{/each}
		</ul>
	{:else if fallback.length}
		<p class="text-sm text-muted-foreground">
			{m.commission_item_uses({
				rates: fallback
					.map((r) => `${ruleWhat(r)} · ${ruleWho(r)}: ${rateText(r, unit)}`)
					.join('; ')
			})}
		</p>
	{:else}
		<p class="text-sm text-muted-foreground">{m.commission_item_none()}</p>
	{/if}
	{#if commission.canManage}
		<Button
			variant="outline"
			class="self-start"
			onclick={() => {
				seed = { itemId: item.id, basis: 'sale' };
				open = true;
			}}><Plus class="size-4" />{m.commission_item_set()}</Button
		>
	{/if}
</div>

{#if commission.canManage}
	<RuleDialog bind:open form={commission.form} people={commission.people} {seed} {unit} lockItem />
{/if}
