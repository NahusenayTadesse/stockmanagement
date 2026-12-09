<script lang="ts">
	import FilterField from './FilterField.svelte';
	import SelectComp from '@nahu/admin-kit/formComponents/SelectComp.svelte';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * A choice among options, with an "any" first that sends `anyValue` (0 or empty): the filter
	 * is off.
	 */
	let {
		name,
		label,
		value,
		options,
		anyLabel = undefined,
		anyValue = ''
	}: {
		name: string;
		label: string;
		value: string | number | null | undefined;
		options: { value: string | number; name: string }[];
		/** Defaults to "Any". Pass null to offer no "any". */
		anyLabel?: string | null;
		anyValue?: string | number;
	} = $props();

	const items = $derived([
		...(anyLabel !== null ? [{ value: anyValue, name: anyLabel ?? m.common_any() }] : []),
		...options
	]);
	/*
	 * What the form will send: the page's value until the reader picks another. With no "any" and
	 * no value, the first option, as a native select would have sent.
	 */
	let picked = $derived<string | number>(
		value ?? (anyLabel === null ? (options[0]?.value ?? '') : anyValue)
	);
</script>

<FilterField {label} for={name}>
	<SelectComp id={name} {name} {label} {items} bind:value={picked} />
</FilterField>
