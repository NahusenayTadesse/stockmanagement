<script lang="ts" generics="T extends Record<string, unknown>">
	import type { Snippet } from 'svelte';
	import type { SuperForm } from 'sveltekit-superforms';

	/**
	 * Shows its contents once the server refused the form on `name`, or once that field is set: a
	 * "Record it anyway" tick that only means something after the server said why. Inside a
	 * `FormDialog`'s fields, whose snippet cannot subscribe to the form's stores itself.
	 */
	let {
		form,
		errors,
		name,
		children
	}: {
		form: SuperForm<T>['form'];
		errors: SuperForm<T>['errors'];
		name: keyof T & string;
		children: Snippet;
	} = $props();

	const refused = $derived(
		Boolean(($errors as Record<string, unknown>)[name]) || Boolean($form[name])
	);
</script>

{#if refused}{@render children()}{/if}
