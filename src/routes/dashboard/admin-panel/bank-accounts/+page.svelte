<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import SettingsLookup from '$lib/components/SettingsLookup.svelte';
	import { choices } from '$lib/format';
	import { add, edit } from './schema';

	let { data } = $props();
</script>

<p class="mb-3 text-muted-foreground">{m.admin_ba_help()}</p>
<SettingsLookup
	bulk
	{data}
	schemas={{ add, edit }}
	config={{
		entity: m.admin_ba_entity(),
		plural: m.admin_ba_plural(),
		fields: [
			{
				name: 'name',
				label: m.admin_ba_name(),
				type: 'text',
				placeholder: m.admin_ba_name_placeholder()
			},
			{
				name: 'kind',
				label: m.admin_pm_kind(),
				type: 'select',
				choices: choices([
					['bank', m.sales_kind_bank],
					['mobile_money', m.sales_kind_mobile]
				])
			},
			{
				name: 'accountHolder',
				label: m.admin_ba_holder(),
				type: 'text',
				required: false
			},
			{
				name: 'accountNumber',
				label: m.admin_ba_number(),
				type: 'text',
				placeholder: m.admin_pm_account_placeholder()
			},
			{ name: 'sortOrder', label: m.admin_ba_order(), type: 'number', required: false },
			{ name: 'status', label: m.admin_ba_shown(), type: 'boolean' }
		]
	}}
/>
