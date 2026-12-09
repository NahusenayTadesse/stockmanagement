<script lang="ts">
	import QuickCreate from '@nahu/admin-kit/formComponents/QuickCreate.svelte';
	import { add } from '$lib/schemas/units';
	import { quickFields, unitFields } from '$lib/lookups';
	import { m } from '$lib/paraglide/messages.js';

	/** A unit of measure made from a picker's "+ Create" row, through the Units screen's action. */
	let dialog: QuickCreate;

	export function open(typed = '') {
		return dialog.open(typed);
	}
</script>

<QuickCreate
	bind:this={dialog}
	title={m.admin_new_unit()}
	entity={m.admin_units_entity()}
	action="/dashboard/admin-panel/units?/add"
	schema={add}
	fields={quickFields(unitFields(), ['name', 'symbol'])}
/>
