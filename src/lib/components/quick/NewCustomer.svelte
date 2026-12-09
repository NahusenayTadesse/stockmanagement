<script lang="ts">
	import QuickCreate from '@nahu/admin-kit/formComponents/QuickCreate.svelte';
	import type { Item } from '@nahu/admin-kit/global';
	import { customerSchema } from '$lib/schemas/customers';
	import CustomerFields from '../CustomerFields.svelte';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * A customer made from a picker's "+ Create" row: the name and a phone, enough to find them
	 * again. Posts to the Customers screen's own `add` action, which hands back `customer`.
	 */
	let dialog: QuickCreate;

	export function open(typed = '') {
		return dialog.open(typed);
	}
</script>

<QuickCreate
	bind:this={dialog}
	title={m.sales_new_customer()}
	description={m.sales_selected_when_saved()}
	action="/dashboard/customers?/add"
	schema={customerSchema}
	pick={(data) => data?.customer as Item | undefined}
>
	{#snippet children({ form, errors })}
		<CustomerFields {form} {errors} idPrefix="quick-customer-" full={false} />
	{/snippet}
</QuickCreate>
