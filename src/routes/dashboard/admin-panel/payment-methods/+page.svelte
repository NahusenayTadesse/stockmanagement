<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import SettingsLookup from '$lib/components/SettingsLookup.svelte';
	import { PAYMENT_KIND_CHOICES } from '$lib/schemas/transactions';
	import { add, edit } from './schema';

	let { data } = $props();
</script>

<SettingsLookup
	bulk
	{data}
	schemas={{ add, edit }}
	config={{
		entity: m.admin_pm_entity(),
		plural: m.admin_pm_plural(),
		fields: [
			{
				name: 'name',
				label: m.common_name(),
				type: 'text',
				placeholder: m.admin_pm_name_placeholder()
			},
			{ name: 'kind', label: m.admin_pm_kind(), type: 'select', choices: PAYMENT_KIND_CHOICES },
			{
				name: 'accountNumber',
				label: m.admin_pm_account(),
				type: 'text',
				required: false,
				placeholder: m.admin_pm_account_placeholder()
			},
			{
				name: 'openingBalance',
				label: m.balances_opening(),
				type: 'money',
				required: false,
				placeholder: m.balances_opening_hint(),
				more: true
			},
			{
				name: 'openingDate',
				label: m.balances_opening_date(),
				type: 'date',
				required: false,
				placeholder: m.balances_opening_date_hint(),
				more: true
			},
			{ name: 'status', label: m.common_status(), type: 'boolean' }
		]
	}}
/>
