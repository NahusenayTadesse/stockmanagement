<script lang="ts">
	import { m } from '$lib/paraglide/messages.js';
	import SettingsLookup from '$lib/components/SettingsLookup.svelte';
	import { categoryFields } from '$lib/lookups';
	import { add, edit } from '$lib/schemas/categories';
	import { useKit } from '@nahu/admin-kit/context';

	let { data } = $props();
	const kit = useKit();
</script>

<SettingsLookup
	bulk
	{data}
	schemas={{ add, edit }}
	config={{
		entity: m.admin_cat_entity(),
		plural: m.admin_cat_plural(),
		fields: categoryFields(kit.has('lots'))
	}}
/>
