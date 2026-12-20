<script lang="ts">
	import type { SuperValidated } from 'sveltekit-superforms';
	import TicketPercent from '@lucide/svelte/icons/ticket-percent';
	import FormDialog from '@nahu/admin-kit/formComponents/FormDialog.svelte';
	import InputComp from '@nahu/admin-kit/formComponents/InputComp.svelte';
	import { promoCodeSave } from '$lib/schemas/commissions';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * A promo code: who it brings sales to, the discount it gives, and for how long. Every part but
	 * the code itself is optional.
	 */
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
		seed?: Record<string, unknown>;
		/** Opened from a person's page: the code is theirs. */
		lockPerson?: boolean;
	} = $props();

	const values = $derived({
		id: 0,
		code: '',
		salesPersonId: 0,
		discountPercent: null,
		validFrom: '',
		validTo: '',
		maxUses: null,
		note: '',
		isActive: true,
		...seed
	});
</script>

<FormDialog
	bind:open
	hideTrigger
	seed={values}
	title={values.id ? m.commission_code_edit() : m.commission_code_new()}
	description={m.commission_code_dialog_hint()}
	action="?/saveCode"
	data={form}
	schema={promoCodeSave}
	submitLabel={m.common_save()}
	submitIcon={TicketPercent}
>
	{#snippet fields({ form, errors })}
		<InputComp {form} {errors} name="id" type="hidden" />
		<InputComp
			{form}
			{errors}
			name="code"
			label={m.commission_sale_code()}
			placeholder={m.commission_sale_code_placeholder()}
			description={m.commission_code_code_hint()}
			required
		/>
		{#if lockPerson}
			<InputComp {form} {errors} name="salesPersonId" type="hidden" />
		{:else}
			<InputComp
				{form}
				{errors}
				name="salesPersonId"
				type="combo"
				label={m.commission_code_whose()}
				items={[{ value: 0, name: m.commission_code_nobody() }, ...people]}
				description={m.commission_code_whose_hint()}
			/>
		{/if}
		<InputComp
			{form}
			{errors}
			name="discountPercent"
			type="number"
			step="any"
			min="0"
			max="100"
			inputmode="decimal"
			label={m.commission_code_discount()}
			description={m.commission_code_discount_hint()}
		/>
		<div class="grid gap-4 sm:grid-cols-2">
			<InputComp
				{form}
				{errors}
				name="validFrom"
				type="date"
				label={m.commission_rule_from()}
				allowEmpty
				futureDays
				oldDays
			/>
			<InputComp
				{form}
				{errors}
				name="validTo"
				type="date"
				label={m.commission_rule_to()}
				allowEmpty
				futureDays
				oldDays
			/>
		</div>
		<InputComp
			{form}
			{errors}
			name="maxUses"
			type="number"
			min="1"
			step="1"
			inputmode="numeric"
			label={m.commission_code_max_uses()}
			description={m.commission_code_max_uses_hint()}
		/>
		<InputComp {form} {errors} name="note" label={m.common_note()} />
		<InputComp
			{form}
			{errors}
			name="isActive"
			type="checkboxSingle"
			label={m.commission_in_use()}
		/>
	{/snippet}
</FormDialog>
