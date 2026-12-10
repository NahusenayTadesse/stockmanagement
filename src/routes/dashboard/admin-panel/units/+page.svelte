<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import SettingsLookup from '$lib/components/SettingsLookup.svelte';
	import { unitFields } from '$lib/lookups';
	import { add, edit } from '$lib/schemas/units';

	let { data } = $props();
</script>

<SettingsLookup
	bulk
	{data}
	schemas={{ add, edit }}
	config={{
		entity: m.admin_units_entity(),
		plural: m.admin_units_plural(),
		fields: unitFields()
	}}
/>
