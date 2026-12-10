<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import SettingsLookup from '$lib/components/SettingsLookup.svelte';
	import { expenseCategoryFields } from '$lib/lookups';
	import { expenseCategoryAdd, expenseCategoryEdit } from '$lib/schemas/expenses';

	let { data } = $props();
</script>

<SettingsLookup
	bulk
	{data}
	schemas={{ add: expenseCategoryAdd, edit: expenseCategoryEdit }}
	description={m.expenses_categories_intro()}
	config={{
		entity: m.expenses_category_entity(),
		plural: m.nav_expense_categories(),
		fields: expenseCategoryFields()
	}}
/>
