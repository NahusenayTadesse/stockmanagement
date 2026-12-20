<script lang="ts">
	import type { SuperValidated } from 'sveltekit-superforms';
	import Trophy from '@lucide/svelte/icons/trophy';
	import FormDialog from '@nahu/admin-kit/formComponents/FormDialog.svelte';
	import InputComp from '@nahu/admin-kit/formComponents/InputComp.svelte';
	import { tierSave } from '$lib/schemas/commissions';
	import { m } from '$lib/paraglide/messages.js';

	/** A monthly bonus: reach this much in a month, earn this much more. */
	let {
		form,
		people,
		open = $bindable(false),
		seed = {},
		lockPerson = false
	}: {
		form: SuperValidated<Record<string, unknown>>;
		people: { value: number; name: string }[];
		open?: boolean;
		seed?: {
			id?: number;
			salesPersonId?: number | null;
			threshold?: number;
			bonusPercent?: number | null;
			bonusAmount?: number | null;
			isActive?: boolean;
		};
		lockPerson?: boolean;
	} = $props();

	const values = $derived({
		id: seed.id ?? 0,
		salesPersonId: seed.salesPersonId ?? 0,
		threshold: seed.threshold ?? undefined,
		bonusKind: seed.bonusPercent ? 'percent' : 'amount',
		bonus: seed.bonusPercent ?? seed.bonusAmount ?? undefined,
		isActive: seed.isActive ?? true
	});
</script>

<FormDialog
	bind:open
	hideTrigger
	seed={values}
	title={values.id ? m.commission_tier_edit() : m.commission_tier_new()}
	description={m.commission_tier_dialog_hint()}
	action="?/saveTier"
	data={form}
	schema={tierSave}
	submitLabel={m.common_save()}
	submitIcon={Trophy}
>
	{#snippet fields({ form, errors, values: v })}
		<InputComp {form} {errors} name="id" type="hidden" />
		{#if lockPerson}
			<InputComp {form} {errors} name="salesPersonId" type="hidden" />
		{:else}
			<InputComp
				{form}
				{errors}
				name="salesPersonId"
				type="combo"
				label={m.commission_rule_who()}
				items={[{ value: 0, name: m.commission_rule_everyone() }, ...people]}
			/>
		{/if}
		<InputComp
			{form}
			{errors}
			name="threshold"
			type="number"
			min="0"
			step="any"
			inputmode="decimal"
			label={m.commission_tier_threshold()}
			description={m.commission_tier_threshold_hint()}
			required
		/>
		<InputComp
			{form}
			{errors}
			name="bonusKind"
			type="radio"
			label={m.commission_tier_kind()}
			items={[
				{ value: 'amount', name: m.commission_tier_kind_amount() },
				{ value: 'percent', name: m.commission_tier_kind_percent() }
			]}
		/>
		<InputComp
			{form}
			{errors}
			name="bonus"
			type="number"
			min="0"
			step="any"
			inputmode="decimal"
			label={v.bonusKind === 'percent' ? m.commission_rule_percent() : m.commission_tier_amount()}
			required
		/>
		<InputComp
			{form}
			{errors}
			name="isActive"
			type="checkboxSingle"
			label={m.commission_in_use()}
		/>
	{/snippet}
</FormDialog>
