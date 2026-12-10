<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import LookupPage from '@nahu/admin-kit/components/lookup/LookupPage.svelte';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import type { LookupRow } from '@nahu/admin-kit/components/lookup/types';
	import BulkActions from '$lib/components/BulkActions.svelte';
	import { activeActions, deleteAction } from '$lib/bulk';
	import { ACTIVE_LABELS } from '$lib/table';

	/**
	 * One settings list (units, branches, locations…): the page's header, then the kit's lookup
	 * screen — add dialog and table — then anything the page adds below it.
	 */
	let {
		data,
		config,
		schemas,
		table = undefined,
		description = undefined,
		bulk = false,
		children = undefined
	}: ComponentProps<typeof LookupPage> & {
		/** A sentence under the title saying what the list is for. */
		description?: string;
		/**
		 * Rows can be ticked and switched on or off together, and deleted together by a super
		 * admin. The page's server needs `orgCrud`'s bulk actions.
		 */
		bulk?: boolean;
		/** More of the page, under the table. */
		children?: Snippet;
	} = $props();

	/**
	 * A list with an on/off `status` opens on tabs for it — "All · Active · Inactive" — unless
	 * the page passes a table of its own.
	 */
	const hasStatus = $derived(
		config.fields.some((field) => field.name === 'status' && field.type === 'boolean')
	);
	const tableOptions = $derived(
		table ??
			(hasStatus
				? { facetKeys: ['status'], facetValueLabels: { status: ACTIVE_LABELS }, tabs: 'status' }
				: {})
	);

	// Bound only for a bulk list: the kit adds the tick-box column when `selected` starts as a list.
	// svelte-ignore state_referenced_locally
	let selected = $state<LookupRow[] | undefined>(bulk ? [] : undefined);
	const bulkActions = $derived([
		...(hasStatus ? activeActions<LookupRow>() : []),
		...(data.isSuperAdmin ? [deleteAction<LookupRow>()] : [])
	]);
</script>

<div class="flex flex-col gap-6">
	<PageHeader title={config.plural} {description} />
	<div class="flex flex-col gap-2">
		<LookupPage {data} {config} {schemas} table={tableOptions} tabTitle={false} bind:selected>
			{#snippet aboveTable()}
				{#if selected && bulkActions.length}
					<BulkActions bind:selected actions={bulkActions} />
				{/if}
			{/snippet}
		</LookupPage>
	</div>
	{@render children?.()}
</div>
