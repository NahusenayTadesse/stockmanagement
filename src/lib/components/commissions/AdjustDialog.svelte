<script lang="ts">
	import type { SuperValidated } from 'sveltekit-superforms';
	import PencilLine from '@lucide/svelte/icons/pencil-line';
	import FormDialog from '@nahu/admin-kit/formComponents/FormDialog.svelte';
	import InputComp from '@nahu/admin-kit/formComponents/InputComp.svelte';
	import { commissionAdjust } from '$lib/schemas/commissions';
	import { m } from '$lib/paraglide/messages.js';

	/** A correction by hand: a prize, a sale missed, or a mistake taken off. */
	let {
		form,
		today,
		open = $bindable(false),
		person = null
	}: {
		form: SuperValidated<Record<string, unknown>>;
		today: string;
		open?: boolean;
		person?: { id: number; name: string } | null;
	} = $props();

	const values = $derived({
		salesPersonId: person?.id ?? 0,
		amount: undefined,
		earnedOn: today,
		note: ''
	});
</script>

<FormDialog
	bind:open
	hideTrigger
	seed={values}
	title={m.commission_adjust_title({ name: person?.name ?? '' })}
	description={m.commission_adjust_hint()}
	action="?/adjust"
	data={form}
	schema={commissionAdjust}
	submitLabel={m.common_save()}
	submitIcon={PencilLine}
>
	{#snippet fields({ form, errors })}
		<InputComp {form} {errors} name="salesPersonId" type="hidden" />
		<InputComp
			{form}
			{errors}
			name="amount"
			type="number"
			step="any"
			inputmode="decimal"
			label={m.commission_adjust_amount()}
			description={m.commission_adjust_amount_hint()}
			required
		/>
		<InputComp {form} {errors} name="earnedOn" type="date" label={m.common_date()} year required />
		<InputComp {form} {errors} name="note" label={m.commission_adjust_reason()} required />
	{/snippet}
</FormDialog>
