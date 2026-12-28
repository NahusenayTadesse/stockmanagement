<script lang="ts">
	import { useRowLink } from '$lib/rowLink';
	import { m } from '$lib/paraglide/messages.js';
	import { DOCUMENT_LABELS, DOCUMENT_STATUS_LABELS } from '$lib/format';
	import Plus from '@lucide/svelte/icons/plus';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import DialogComp from '@nahu/admin-kit/formComponents/DialogComp.svelte';
	import LoadingBtn from '@nahu/admin-kit/formComponents/LoadingBtn.svelte';
	import Errors from '@nahu/admin-kit/formComponents/Errors.svelte';
	import { createForm } from '@nahu/admin-kit/forms/createForm';
	import { documentHeader } from '$lib/schemas/stock';
	import DocumentHeaderFields from './DocumentHeaderFields.svelte';
	import { columns as documentColumns } from './columns';
	import { selectColumn } from '@nahu/admin-kit/components/Table/select-column';
	import BulkActions from '$lib/components/BulkActions.svelte';
	import type { BulkAction } from '$lib/bulk';
	import Ban from '@lucide/svelte/icons/ban';
	import { rowActionsColumn } from '$lib/rowActions';

	let { data } = $props();
	const rowLink = useRowLink();
	let open = $state(false);

	type Row = (typeof data.documents)[number];
	/** Ticked documents: drafts among them can be cancelled together, by someone who may post. */
	let selected = $state<Row[]>([]);
	const actionsColumn = rowActionsColumn<Row>((row) => {
		const draft = row.status === 'draft';
		return {
			href: rowLink('document', row.id) ?? null,
			editable: draft && data.canDraft,
			name: row.number ?? `#${row.id}`,
			cancelAction:
				draft && data.canCancel ? `/dashboard/stock/documents/${row.id}?/cancel` : undefined
		};
	});
	const columns = $derived([
		...(data.canCancel ? [selectColumn<Row>((row) => row.number ?? `#${row.id}`)] : []),
		...documentColumns,
		actionsColumn
	]);
	const bulkActions = $derived<BulkAction<Row>[]>([
		{
			action: '?/bulkCancel',
			label: (count) => m.stock_bulk_cancel({ count }),
			title: (count) => m.stock_bulk_cancel_title({ count }),
			description: m.stock_bulk_cancel_desc(),
			icon: Ban,
			variant: 'destructive',
			applies: (row) => row.status === 'draft'
		}
	]);

	// svelte-ignore state_referenced_locally
	const { form, errors, enhance, delayed, allErrors } = createForm(data.form, documentHeader);
</script>

<div class="flex flex-col gap-4">
	<PageHeader title={m.stock_docs_title()} description={m.stock_docs_intro()}>
		{#snippet actions()}
			{#if data.canDraft}
				<span class="inline-flex" data-tour="documents-new">
					<DialogComp bind:open title={m.stock_docs_new()} variant="default" IconComp={Plus}>
						<form
							method="POST"
							action="?/create"
							use:enhance
							id="create"
							class="flex flex-col gap-4"
						>
							<Errors allErrors={$allErrors} />
							<DocumentHeaderFields
								{form}
								{errors}
								locations={data.locations}
								destinations={data.destinations}
								suppliers={data.suppliers}
								supplierForm={data.supplierForm}
								customers={data.customers}
								customerForm={data.customerForm}
							/>
							<Button type="submit" form="create">
								{#if $delayed}<LoadingBtn
										name={m.stock_creating()}
									/>{:else}{m.stock_create_draft()}{/if}
							</Button>
						</form>
					</DialogComp>
				</span>
			{/if}
		{/snippet}
	</PageHeader>

	<div data-tour="documents-list" class="flex flex-col gap-2">
		{#if data.canCancel}<BulkActions bind:selected actions={bulkActions} />{/if}
		<DataTable
			data={data.documents}
			{columns}
			bind:selected
			getRowId={(row) => String(row.id)}
			fileName={m.stock_docs_title()}
			facetKeys={['type', 'status', 'from', 'to', 'createdBy']}
			facetValueLabels={{ type: DOCUMENT_LABELS, status: DOCUMENT_STATUS_LABELS }}
			tabs="status"
			charts
			rowHref={(r) => rowLink('document', r.id)}
		/>
	</div>
</div>
