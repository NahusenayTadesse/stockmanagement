<script lang="ts">
	import type { SuperValidated } from 'sveltekit-superforms';
	import HandCoins from '@lucide/svelte/icons/hand-coins';
	import FormDialog from '@nahu/admin-kit/formComponents/FormDialog.svelte';
	import InputComp from '@nahu/admin-kit/formComponents/InputComp.svelte';
	import { formatETB } from '@nahu/admin-kit/global';
	import { commissionPay } from '$lib/schemas/commissions';
	import { m } from '$lib/paraglide/messages.js';

	/** Paying one person everything they are owed, up to a day, as one payment. */
	let {
		form,
		methods,
		today,
		open = $bindable(false),
		person = null
	}: {
		form: SuperValidated<Record<string, unknown>>;
		methods: { value: number; name: string }[];
		today: string;
		open?: boolean;
		person?: { id: number; name: string; owed: number; waiting?: number } | null;
	} = $props();

	const values = $derived({
		salesPersonId: person?.id ?? 0,
		upTo: today,
		methodId: methods[0]?.value ?? 0,
		occurredOn: today,
		reference: ''
	});
</script>

<FormDialog
	bind:open
	hideTrigger
	seed={values}
	title={m.commission_pay_title({ name: person?.name ?? '' })}
	description={person
		? person.waiting
			? m.commission_pay_desc_waiting({
					amount: formatETB(person.owed),
					waiting: formatETB(person.waiting)
				})
			: m.commission_pay_desc({ amount: formatETB(person.owed) })
		: undefined}
	action="?/pay"
	data={form}
	schema={commissionPay}
	submitLabel={m.commission_pay()}
	submitIcon={HandCoins}
>
	{#snippet fields({ form, errors })}
		<InputComp {form} {errors} name="salesPersonId" type="hidden" />
		<InputComp
			{form}
			{errors}
			name="upTo"
			type="date"
			label={m.commission_pay_up_to()}
			description={m.commission_pay_up_to_hint()}
			year
			required
		/>
		<InputComp
			{form}
			{errors}
			name="methodId"
			type="select"
			label={m.tax_paid_from()}
			items={methods}
			required
		/>
		<InputComp
			{form}
			{errors}
			name="occurredOn"
			type="date"
			label={m.tax_paid_on()}
			year
			required
		/>
		<InputComp {form} {errors} name="reference" label={m.sales_tx_reference()} />
	{/snippet}
</FormDialog>
