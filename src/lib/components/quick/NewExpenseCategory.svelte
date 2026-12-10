<script lang="ts">
	import QuickCreate from '@nahu/admin-kit/formComponents/QuickCreate.svelte';
	import { expenseCategoryAdd } from '$lib/schemas/expenses';
	import { expenseCategoryFields, quickFields } from '$lib/lookups';
	import { m } from '$lib/paraglide/messages.js';

	/** An expense category made from the picker's "+ Create", through its settings screen's action. */
	let dialog: QuickCreate;

	export function open(typed = '') {
		return dialog.open(typed);
	}
</script>

<QuickCreate
	bind:this={dialog}
	title={m.expenses_new_category()}
	entity={m.expenses_category_entity()}
	action="/dashboard/admin-panel/expense-categories?/add"
	schema={expenseCategoryAdd}
	fields={quickFields(expenseCategoryFields(), ['name', 'nameAm'])}
/>
