<script lang="ts">
	import { resolve } from '$app/paths';
	import Plus from '@lucide/svelte/icons/plus';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import { Badge } from '@nahu/admin-kit/components/ui/badge/index.js';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { m } from '$lib/paraglide/messages.js';
	import WarrantyEditor from './WarrantyEditor.svelte';

	let { data } = $props();

	const page = resolve('/dashboard/admin-panel/warranty');
	const isNew = $derived(data.selectedId === null);
</script>

<svelte:head><title>{m.sales_warranty_settings_title()}</title></svelte:head>

<div class="flex flex-col gap-6">
	<PageHeader
		title={m.sales_warranty_settings_title()}
		description={m.sales_warranty_settings_intro()}
	>
		{#snippet actions()}
			<Button href="{page}?id=new" variant="outline"><Plus /> {m.sales_warranty_new()}</Button>
		{/snippet}
	</PageHeader>

	{#if data.templates.length}
		<nav class="flex flex-wrap gap-2" aria-label={m.sales_warranty_templates()}>
			{#each data.templates as template (template.id)}
				<Button
					href="{page}?id={template.id}"
					size="sm"
					variant={template.id === data.selectedId ? 'default' : 'outline'}
					aria-current={template.id === data.selectedId ? 'page' : undefined}
				>
					{template.name}
					{#if template.isDefault}
						<Badge variant="secondary" class="ml-1">{m.sales_warranty_default()}</Badge>
					{/if}
				</Button>
			{/each}
			{#if isNew}
				<Button size="sm" variant="default" aria-current="page"
					><Plus /> {m.sales_warranty_new()}</Button
				>
			{/if}
		</nav>
	{:else}
		<Notice tone="info">{m.sales_warranty_none_yet()}</Notice>
	{/if}

	{#key data.selectedId ?? 'new'}
		<WarrantyEditor {data} />
	{/key}
</div>
