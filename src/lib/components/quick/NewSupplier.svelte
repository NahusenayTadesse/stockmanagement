<script lang="ts">
	import QuickCreate from '@nahu/admin-kit/formComponents/QuickCreate.svelte';
	import type { Item } from '@nahu/admin-kit/global';
	import { supplierSchema } from '$lib/schemas/suppliers';
	import SupplierFields from '../SupplierFields.svelte';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * A supplier made from a picker's "+ Create" row — so receiving is never held up by a supplier
	 * that has not been set up yet. Posts to the Suppliers screen's own `add` action, which hands
	 * the new supplier back as `supplier`.
	 */
	let dialog: QuickCreate;

	export function open(typed = '') {
		return dialog.open(typed);
	}
</script>

<QuickCreate
	bind:this={dialog}
	title={m.purchasing_new_supplier()}
	description={m.purchasing_selected_when_saved()}
	action="/dashboard/suppliers?/add"
	schema={supplierSchema}
	pick={(data) => data?.supplier as Item | undefined}
>
	{#snippet children({ form, errors })}
		<SupplierFields {form} {errors} idPrefix="quick-supplier-" full={false} />
	{/snippet}
</QuickCreate>
