<script lang="ts">
	import { resolve } from '$app/paths';
	import Printer from '@lucide/svelte/icons/printer';
	import Settings from '@lucide/svelte/icons/settings';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { Label } from '@nahu/admin-kit/components/ui/label/index.js';
	import SelectComp from '@nahu/admin-kit/formComponents/SelectComp.svelte';
	import WarrantyCertificate from '$lib/components/warranty/WarrantyCertificate.svelte';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();
	let pickForm = $state<HTMLFormElement>();
</script>

<svelte:head>
	<title>{data.certificate.title} {data.certificate.invoice}</title>
</svelte:head>

<div class="sheet-page">
	<div class="toolbar print:hidden">
		{#if data.templates.length > 1}
			<!-- A GET form: another template is another page, printed the same way. -->
			<form method="GET" bind:this={pickForm} class="flex items-center gap-2">
				<Label for="warranty-template" class="whitespace-nowrap"
					>{m.sales_warranty_template()}</Label
				>
				<SelectComp
					id="warranty-template"
					name="template"
					label={m.sales_warranty_template()}
					items={data.templates}
					value={data.templateId ?? undefined}
					onValueChange={() => queueMicrotask(() => pickForm?.requestSubmit())}
				/>
			</form>
		{/if}
		<div class="ml-auto flex flex-wrap gap-2">
			{#if data.canEditTemplates}
				<Button variant="outline" href={resolve('/dashboard/admin-panel/warranty')}
					><Settings /> {m.sales_warranty_edit_templates()}</Button
				>
			{/if}
			<Button onclick={() => window.print()}><Printer /> {m.sales_warranty_print()}</Button>
		</div>
	</div>
	<p class="hint print:hidden">{m.sales_warranty_print_hint()}</p>

	<div class="paper">
		<WarrantyCertificate {...data.certificate} />
	</div>
</div>

<style>
	.sheet-page {
		min-height: 100vh;
		background: #e9eaee;
		padding: 1.5rem 1rem 3rem;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 0.75rem;
	}
	.toolbar {
		width: 210mm;
		max-width: 100%;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem;
	}
	.hint {
		width: 210mm;
		max-width: 100%;
		font-size: 0.8rem;
		color: #555;
	}
	.paper {
		max-width: 100%;
		overflow-x: auto;
		box-shadow:
			0 1px 3px rgb(0 0 0 / 0.12),
			0 12px 32px rgb(0 0 0 / 0.12);
	}
	@media print {
		/* Said here too: this file's display rules outrank Tailwind's print:hidden. */
		.toolbar,
		.hint {
			display: none;
		}
		.sheet-page {
			display: block;
			min-height: 0;
			padding: 0;
			background: none;
		}
		.paper {
			box-shadow: none;
			overflow: visible;
		}
	}
	/* The certificate draws its own margins and frame; the browser's would push it off the sheet. */
	@page {
		size: A4;
		margin: 0;
	}
</style>
