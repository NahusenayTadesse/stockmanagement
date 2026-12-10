<script lang="ts">
	import type { ColumnDef } from '@tanstack/table-core';
	import { SvelteSet } from 'svelte/reactivity';
	import { resolve } from '$app/paths';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import CircleX from '@lucide/svelte/icons/circle-x';
	import SkipForward from '@lucide/svelte/icons/skip-forward';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import PartyPopper from '@lucide/svelte/icons/party-popper';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import { renderComponent } from '@nahu/admin-kit/components/ui/data-table/index.js';
	import * as Card from '@nahu/admin-kit/components/ui/card/index.js';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import ActionForm from '@nahu/admin-kit/formComponents/ActionForm.svelte';
	import FormDialog from '@nahu/admin-kit/formComponents/FormDialog.svelte';
	import InputComp from '@nahu/admin-kit/formComponents/InputComp.svelte';
	import LoadingBtn from '@nahu/admin-kit/formComponents/LoadingBtn.svelte';
	import { useKit } from '@nahu/admin-kit/context';
	import { ethiopianDateTime } from '@nahu/admin-kit/tableCells';
	import BulkActions from '$lib/components/BulkActions.svelte';
	import type { BulkAction } from '$lib/bulk';
	import ReceiptViewer from '$lib/components/receipts/ReceiptViewer.svelte';
	import ReceiptThumb from '$lib/components/receipts/ReceiptThumb.svelte';
	import ReceiptChecks from '$lib/components/receipts/ReceiptChecks.svelte';
	import { signedAmount } from '$lib/format';
	import { dateCell, longText, NAME_LENGTH, sortable, statusCell, textColumn } from '$lib/table';
	import { rejectSchema } from '$lib/schemas/transactions';
	import { STATUS_WORD, statusText } from '../columns';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * Check receipts. The oldest waiting payment is on the card at the top: its screenshot on the
	 * left, what to look for on it on the right, and Verify or Reject under that. Deciding moves the
	 * card on to the next one; Skip leaves one for later. The list underneath holds the rest — press
	 * a picture to bring that payment onto the card, or tick several and verify them at once.
	 */
	let { data } = $props();
	type Row = (typeof data.rows)[number];
	const kit = useKit();

	let picked = $state<number | null>(null);
	const skipped = new SvelteSet<number>();
	let rejecting = $state(false);
	let selected = $state<Row[]>([]);

	const waitingRows = $derived(data.rows.filter((r) => r.status === 'recorded'));
	const current = $derived(
		data.rows.find((r) => r.id === picked) ??
			data.rows.find((r) => r.id === data.focus && !skipped.has(r.id)) ??
			(data.tab === 'waiting'
				? (waitingRows.find((r) => r.canDecide && !skipped.has(r.id)) ?? null)
				: null)
	);
	const position = $derived(current ? waitingRows.indexOf(current) + 1 : 0);
	const decidableLeft = $derived(waitingRows.filter((r) => r.canDecide).length);

	function pick(id: number) {
		picked = id;
		document.getElementById('review')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}
	function skip(id: number) {
		skipped.add(id);
		if (picked === id) picked = null;
	}

	const tabHref = (tab: string) => `${resolve('/dashboard/transactions/verify')}?show=${tab}`;
	const tabs = $derived([
		{ key: 'waiting', label: m.sales_review_tab_waiting({ count: data.waiting }) },
		{ key: 'verified', label: m.sales_review_tab_verified() },
		{ key: 'rejected', label: m.sales_review_tab_rejected() },
		{ key: 'all', label: m.sales_review_tab_all() }
	]);

	/** Words for a reason the reviewer would otherwise type: tap one, change it if needed. */
	const REASONS = [
		m.sales_review_reason_amount,
		m.sales_review_reason_account,
		m.sales_review_reason_unreadable,
		m.sales_review_reason_used,
		m.sales_review_reason_not_arrived
	];

	const bulk: BulkAction<Row>[] = [
		{
			action: '?/verify',
			label: (count) => m.sales_review_bulk_verify({ count }),
			title: (count) => m.sales_review_bulk_verify_title({ count }),
			description: m.sales_review_bulk_verify_desc(),
			icon: CircleCheck,
			variant: 'default',
			applies: (row) => row.canDecide
		}
	];

	const statusOf = (row: Row) =>
		row.rejectedAt ? m.sales_review_status_rejected() : statusText(row.status);

	const columns: ColumnDef<Row>[] = [
		{
			id: 'file',
			get header() {
				return m.sales_review_receipt();
			},
			enableSorting: false,
			cell: ({ row }) =>
				renderComponent(ReceiptThumb, {
					file: row.original.files[0],
					count: row.original.fileCount,
					label: m.sales_review_show({ id: row.original.id }),
					onopen: () => pick(row.original.id)
				})
		},
		{ accessorKey: 'occurredOn', header: sortable(m.common_date), cell: dateCell },
		{
			accessorKey: 'amount',
			meta: { align: 'right' },
			header: sortable(m.sales_amount),
			cell: ({ row }) => signedAmount(row.original.direction, row.original.amount)
		},
		{
			accessorKey: 'method',
			header: sortable(m.sales_method),
			cell: (info) => info.getValue() ?? '—'
		},
		{ accessorKey: 'party', header: sortable(m.sales_from_to), cell: longText(NAME_LENGTH) },
		textColumn<Row>('reference', m.common_reference),
		{
			accessorKey: 'warnings',
			header: sortable(m.sales_review_to_look_at),
			cell: ({ row }) =>
				[
					row.original.flags.sameFile && m.sales_review_flag_same(),
					row.original.flags.noFile && m.sales_review_flag_none(),
					row.original.flags.futureDate && m.sales_review_flag_date()
				]
					.filter(Boolean)
					.join(' · ')
		},
		{
			accessorKey: 'status',
			header: sortable(m.common_status),
			cell: ({ row }) =>
				statusCell(
					row.original.rejectedAt ? 'rejected' : STATUS_WORD[row.original.status],
					statusOf(row.original)
				)
		},
		textColumn<Row>('recordedBy', m.sales_recorded_by),
		textColumn<Row>('branch', m.common_branch)
	];

	/** For the header filters: whether a receipt came with it. */
	const rows = $derived(
		data.rows.map((r) => ({ ...r, receipt: r.fileCount ? 'attached' : 'none' }))
	);
</script>

<svelte:head><title>{m.sales_review_title()}</title></svelte:head>

<div class="flex flex-col gap-6">
	<PageHeader title={m.sales_review_title()} description={m.sales_review_intro()} />

	<nav class="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1" aria-label={m.sales_review_which()}>
		{#each tabs as tab (tab.key)}
			<Button
				href={tabHref(tab.key)}
				size="sm"
				variant={data.tab === tab.key ? 'default' : 'outline'}
				class="shrink-0"
				aria-current={data.tab === tab.key ? 'page' : undefined}>{tab.label}</Button
			>
		{/each}
	</nav>

	<section id="review" class="scroll-mt-20">
		{#if current}
			<Card.Root>
				<Card.Header class="flex flex-row flex-wrap items-start justify-between gap-3">
					<div>
						<Card.Title class="text-2xl tabular-nums">
							{signedAmount(current.direction, current.amount)}
						</Card.Title>
						<Card.Description>
							{#if current.status === 'recorded' && position}
								{m.sales_review_position({ n: position, total: data.waiting })} ·
							{/if}
							#{current.id} · {current.method ?? m.sales_not_said()} · {current.party ?? '—'}
						</Card.Description>
					</div>
					{#if kit.canOpen('/dashboard/transactions/1')}
						<Button
							variant="ghost"
							size="sm"
							href={resolve('/dashboard/transactions/[id]', { id: String(current.id) })}
						>
							<ExternalLink />{m.sales_review_open_payment()}
						</Button>
					{/if}
				</Card.Header>
				<Card.Content>
					<div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_26rem]">
						{#key current.id}
							<ReceiptViewer files={current.files} height="max-h-[65vh]" />
						{/key}
						<div class="flex flex-col gap-4">
							<ReceiptChecks row={current} />

							{#if current.canDecide}
								<div class="flex flex-col gap-2">
									<ActionForm action="?/verify" fields={{ ids: String(current.id) }} reset={false}>
										{#snippet children({ busy })}
											<Button type="submit" size="lg" class="w-full" disabled={Boolean(busy)}>
												{#if busy}<LoadingBtn
														name={m.sales_review_verifying()}
													/>{:else}<CircleCheck />
													{m.sales_review_verify()}{/if}
											</Button>
										{/snippet}
									</ActionForm>
									<div class="grid grid-cols-2 gap-2">
										<Button
											variant="outline"
											class="text-destructive"
											onclick={() => (rejecting = true)}
										>
											<CircleX />{m.sales_review_reject()}
										</Button>
										{#if data.tab === 'waiting'}
											<Button variant="ghost" onclick={() => skip(current.id)}>
												<SkipForward />{m.sales_review_skip()}
											</Button>
										{/if}
									</div>
								</div>
							{:else if current.rejectedAt}
								<Notice tone="danger">
									{m.sales_review_rejected_by({
										name: current.rejectedBy ?? '—',
										when: ethiopianDateTime(current.rejectedAt)
									})}
									{#if current.voidReason}<br />{current.voidReason}{/if}
								</Notice>
							{:else if current.status === 'verified'}
								<Notice tone="success">
									{m.sales_review_verified_by({
										name: current.verifiedBy ?? '—',
										when: current.verifiedAt ? ethiopianDateTime(current.verifiedAt) : '—'
									})}
								</Notice>
							{:else if current.status === 'void'}
								<Notice tone="warning"
									>{m.sales_review_voided({ reason: current.voidReason ?? '—' })}</Notice
								>
							{/if}
						</div>
					</div>
				</Card.Content>
			</Card.Root>
		{:else if data.tab === 'waiting'}
			<Notice tone={decidableLeft ? 'info' : 'success'}>
				<div class="flex flex-wrap items-center gap-3">
					{#if decidableLeft}
						<span>{m.sales_review_all_skipped({ count: decidableLeft })}</span>
						<Button size="sm" variant="outline" onclick={() => skipped.clear()}
							>{m.sales_review_start_again()}</Button
						>
					{:else}
						<PartyPopper class="size-5" aria-hidden="true" />
						<span
							>{waitingRows.length ? m.sales_review_only_yours() : m.sales_review_all_done()}</span
						>
					{/if}
				</div>
			</Notice>
		{:else}
			<p class="text-sm text-muted-foreground">{m.sales_review_pick_one()}</p>
		{/if}
	</section>

	{#if data.tab === 'waiting'}<BulkActions bind:selected actions={bulk} />{/if}

	<DataTable
		data={rows}
		{columns}
		variant="list"
		search
		fileName={m.sales_review_title()}
		bind:selected
		getRowId={(r) => String(r.id)}
		facetKeys={['receipt', 'method', 'recordedBy']}
		facetLabels={{
			receipt: m.sales_review_receipt(),
			method: m.sales_method(),
			recordedBy: m.sales_recorded_by()
		}}
		facetValueLabels={{
			receipt: { attached: m.sales_review_attached(), none: m.sales_review_none_attached() }
		}}
		rowClass={(r) =>
			r.id === current?.id
				? 'bg-primary/10'
				: r.warnings && r.status === 'recorded'
					? 'bg-warning/10'
					: null}
	/>
</div>

<FormDialog
	title={current ? m.sales_review_reject_title({ id: current.id }) : m.sales_review_reject()}
	description={m.sales_review_reject_desc()}
	action="?/reject"
	data={data.rejectForm}
	schema={rejectSchema}
	bind:open={rejecting}
	hideTrigger
	seed={current ? { id: current.id, reason: '' } : undefined}
	submitLabel={m.sales_review_reject_submit()}
	submitVariant="destructive"
>
	{#snippet fields({ form, errors })}
		<InputComp type="hidden" name="id" {form} {errors} />
		<div class="flex flex-wrap gap-1">
			{#each REASONS as reason (reason)}
				<Button
					size="sm"
					variant="outline"
					onclick={() => form.update((f) => ({ ...f, reason: reason() }))}>{reason()}</Button
				>
			{/each}
		</div>
		<InputComp
			label={m.sales_why()}
			name="reason"
			type="textarea"
			rows={3}
			{form}
			{errors}
			required
		/>
	{/snippet}
</FormDialog>
