<script lang="ts">
	import QuickCreate from '@nahu/admin-kit/formComponents/QuickCreate.svelte';
	import { add } from '$lib/schemas/categories';
	import { categoryFields, quickFields } from '$lib/lookups';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * A category made from a picker's "+ Create" row, through the Categories screen's own action.
	 * Asks for the names only; the expiry settings keep their defaults and are on that screen.
	 */
	let dialog: QuickCreate;

	export function open(typed = '') {
		return dialog.open(typed);
	}
</script>

<QuickCreate
	bind:this={dialog}
	title={m.admin_new_category()}
	entity={m.admin_cat_entity()}
	action="/dashboard/admin-panel/categories?/add"
	schema={add}
	fields={quickFields(categoryFields(), ['name', 'nameAm'])}
/>
