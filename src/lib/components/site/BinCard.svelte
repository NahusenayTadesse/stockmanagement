<script lang="ts">
	import type { ColumnDef } from '@tanstack/table-core';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import { renderSnippet } from '@nahu/admin-kit/components/ui/data-table/index.js';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * The home page's picture: a bin card — the form every storekeeper already keeps on paper —
	 * filled in by the system. Four movements of one item, each with the document that caused it,
	 * and the balance they leave, in the green corner block of the Digital Construct mark.
	 *
	 * The rows arrive one after another when the page opens, the way postings do; with reduced
	 * motion they are simply there.
	 */
	const rows = $derived([
		{
			day: m.site_bin_day({ day: 12 }),
			doc: 'BOL-GRN-2019-00041',
			what: m.site_bin_row_receipt(),
			qtyIn: '400',
			qtyOut: '',
			balance: '520'
		},
		{
			day: m.site_bin_day({ day: 14 }),
			doc: 'BOL-ISS-2019-00388',
			what: m.site_bin_row_sale(),
			qtyIn: '',
			qtyOut: '120',
			balance: '400'
		},
		{
			day: m.site_bin_day({ day: 15 }),
			doc: 'BOL-TRF-2019-00017',
			what: m.site_bin_row_transfer(),
			qtyIn: '',
			qtyOut: '100',
			balance: '300'
		},
		{
			day: m.site_bin_day({ day: 18 }),
			doc: 'BOL-ADJ-2019-00006',
			what: m.site_bin_row_adjustment(),
			qtyIn: '',
			qtyOut: '2',
			balance: '298'
		}
	]);

	type Row = {
		day: string;
		doc: string;
		what: string;
		qtyIn: string;
		qtyOut: string;
		balance: string;
		opening?: boolean;
	};

	/** The balance brought forward, then the postings. */
	const lines = $derived<Row[]>([
		{
			opening: true,
			day: '',
			doc: '',
			what: m.site_bin_opening(),
			qtyIn: '',
			qtyOut: '',
			balance: '120'
		},
		...rows
	]);

	const columns = $derived<ColumnDef<Row>[]>([
		{
			id: 'day',
			header: m.common_date(),
			cell: ({ row }) => renderSnippet(dayCell, row.original)
		},
		{
			id: 'doc',
			header: m.site_bin_col_document(),
			cell: ({ row }) => renderSnippet(docCell, row.original)
		},
		{
			id: 'in',
			header: m.site_bin_col_in(),
			meta: { class: 'num' },
			cell: ({ row }) => renderSnippet(inCell, row.original)
		},
		{ accessorKey: 'qtyOut', header: m.site_bin_col_out(), meta: { class: 'num' } },
		{
			id: 'balance',
			header: m.site_bin_col_balance(),
			meta: { class: 'num' },
			cell: ({ row }) => renderSnippet(balanceCell, row.original)
		}
	]);
</script>

{#snippet dayCell(row: Row)}<span class="day">{row.day}</span>{/snippet}

{#snippet docCell(row: Row)}
	{#if row.opening}
		{row.what}
	{:else}
		<span class="what">{row.what}</span>
		<span class="doc">{row.doc}</span>
	{/if}
{/snippet}

{#snippet inCell(row: Row)}<span class="in">{row.qtyIn}</span>{/snippet}

{#snippet balanceCell(row: Row)}<span class={{ bal: !row.opening }}>{row.balance}</span>{/snippet}

<figure class="bin" aria-label={m.site_bin_aria()}>
	<header class="bin-head">
		<div>
			<p class="bin-title">{m.site_bin_title()}</p>
			<p class="bin-item">{m.site_bin_item()}</p>
		</div>
		<p class="bin-place">{m.site_bin_place()}</p>
	</header>

	<DataTable
		variant="print"
		class="bin-table"
		data={lines}
		{columns}
		rowClass={(row) => (row.opening ? 'opening' : 'posted')}
	/>

	<footer class="bin-foot">
		<dl class="bin-value">
			<dt>{m.site_bin_value_label()}</dt>
			<dd>ETB 432,100.00</dd>
		</dl>
		<div class="bin-balance">
			<span class="bin-balance-number">298</span>
			<span class="bin-balance-label">{m.site_bin_on_hand()}</span>
		</div>
	</footer>
</figure>

<style>
	.bin {
		/* The mark's silhouette: square everywhere but the corner the green block sits in. */
		--corner: 7.5rem;
		position: relative;
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: 6px 6px var(--corner) 6px;
		background: var(--card);
		color: var(--card-foreground);
		box-shadow: 14px 14px 0 0 color-mix(in srgb, var(--brand-navy) 9%, transparent);
	}
	:global(.dark) .bin {
		box-shadow: 14px 14px 0 0 rgb(255 255 255 / 0.04);
	}

	.bin-head {
		display: flex;
		align-items: flex-end;
		justify-content: space-between;
		gap: 1rem;
		padding: 1rem 1.25rem;
		background: var(--brand-navy);
		color: #fff;
	}
	.bin-title {
		font-family: var(--font-display);
		font-size: 1.5rem;
		font-weight: 600;
		line-height: 1;
	}
	.bin-item {
		margin-top: 0.4rem;
		font-size: 0.875rem;
		line-height: 1.3;
		color: rgb(255 255 255 / 0.82);
	}
	.bin-place {
		flex-shrink: 0;
		border: 1px solid rgb(255 255 255 / 0.35);
		padding: 0.15rem 0.5rem;
		font-size: 0.75rem;
		line-height: 1.4;
	}

	/* The kit's paper table, ruled the way the card is. */
	.bin :global(.bin-table) {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.875rem;
	}
	.bin :global(.bin-table th) {
		padding: 0.6rem 0.5rem;
		border-bottom: 1px solid var(--border);
		text-align: left;
		font-size: 0.75rem;
		font-weight: 600;
		color: var(--muted-foreground);
	}
	.bin :global(.bin-table tr) {
		border-bottom: 0;
	}
	.bin :global(.bin-table td) {
		padding: 0.6rem 0.5rem;
		border-bottom: 1px solid var(--border);
		vertical-align: top;
	}
	.bin :global(.bin-table th:first-child),
	.bin :global(.bin-table td:first-child) {
		padding-left: 1.25rem;
	}
	.bin :global(.bin-table th:last-child),
	.bin :global(.bin-table td:last-child) {
		padding-right: 1.25rem;
	}
	.bin :global(.bin-table .num) {
		text-align: right;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.day {
		white-space: nowrap;
		color: var(--muted-foreground);
	}
	.what {
		display: block;
		font-weight: 500;
	}
	.doc {
		display: block;
		font-size: 0.75rem;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
	.in {
		color: var(--brand-green-ink);
		font-weight: 600;
	}
	.bal {
		font-weight: 600;
	}
	.bin :global(.bin-table .opening td) {
		color: var(--muted-foreground);
	}

	.bin-foot {
		display: flex;
		align-items: stretch;
		justify-content: space-between;
		gap: 1rem;
		min-height: var(--corner);
	}
	.bin-value {
		align-self: center;
		padding: 1rem 1.25rem;
	}
	.bin-value dt {
		font-size: 0.75rem;
		color: var(--muted-foreground);
	}
	.bin-value dd {
		font-size: 1.05rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	/* The green quarter of the mark, holding what the card is for: the balance. */
	.bin-balance {
		display: flex;
		width: calc(var(--corner) + 2.5rem);
		flex-direction: column;
		justify-content: center;
		padding: 0.75rem 1rem 1rem 1.25rem;
		background: var(--brand-green);
		color: var(--brand-navy);
		transform-origin: bottom right;
	}
	.bin-balance-number {
		font-family: var(--font-display);
		font-size: 3rem;
		font-weight: 700;
		line-height: 0.9;
		font-variant-numeric: tabular-nums;
	}
	.bin-balance-label {
		font-size: 0.8rem;
		font-weight: 600;
		line-height: 1.3;
	}

	@media (max-width: 30rem) {
		.bin {
			--corner: 6rem;
		}
		.bin-balance-number {
			font-size: 2.5rem;
		}
		/* Clear of the rounded corner, which cuts into the block's bottom right. */
		.bin-balance {
			padding-right: 2rem;
		}
		.doc {
			display: none;
		}
		.bin :global(.bin-table th),
		.bin :global(.bin-table td) {
			padding-inline: 0.35rem;
		}
		.bin :global(.bin-table th:first-child),
		.bin :global(.bin-table td:first-child) {
			padding-left: 0.85rem;
		}
		.bin :global(.bin-table th:last-child),
		.bin :global(.bin-table td:last-child) {
			padding-right: 0.85rem;
		}
	}

	@media (prefers-reduced-motion: no-preference) {
		.bin :global(.bin-table .posted) {
			animation: post 0.45s ease-out both;
			animation-delay: calc(0.5s + var(--i, 0) * 0.55s);
		}
		/* Each posting a beat after the one above it (the first row is the opening balance). */
		.bin :global(.bin-table .posted:nth-child(3)) {
			--i: 1;
		}
		.bin :global(.bin-table .posted:nth-child(4)) {
			--i: 2;
		}
		.bin :global(.bin-table .posted:nth-child(5)) {
			--i: 3;
		}
		.bin-balance {
			animation: stamp 0.4s cubic-bezier(0.2, 0.9, 0.3, 1.2) both;
			animation-delay: 2.9s;
		}
	}
	@keyframes post {
		from {
			opacity: 0;
			background: color-mix(in srgb, var(--brand-green) 28%, transparent);
		}
		to {
			opacity: 1;
			background: transparent;
		}
	}
	@keyframes stamp {
		from {
			transform: scale(0.4);
			opacity: 0;
		}
		to {
			transform: scale(1);
			opacity: 1;
		}
	}
</style>
