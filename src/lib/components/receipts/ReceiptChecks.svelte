<script lang="ts">
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import Info from '@lucide/svelte/icons/info';
	import { resolve } from '$app/paths';
	import { useKit } from '@nahu/admin-kit/context';
	import { formatETB } from '@nahu/admin-kit/global';
	import { ethiopianDateTime } from '@nahu/admin-kit/tableCells';
	import { DOCUMENT_LABELS, ethiopianDay } from '$lib/format';
	import type { ReviewRow } from '$lib/server/receiptReview';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * What to compare the receipt with, one line each, in the order the eye reads a transfer
	 * screenshot: the amount, the account, the transaction number, the date, the picture itself, who
	 * paid. A line that needs a second look is amber and says why; the rest are ticked or neutral.
	 * Ported from Alpha Steel's receipt review.
	 */
	let { row }: { row: ReviewRow } = $props();
	const kit = useKit();
	const isCash = $derived(row.methodKind === 'cash');
	const incoming = $derived(row.direction === 'in');

	type Line = { tone: 'ok' | 'warn' | 'info'; title: string; value: string; note?: string };
	const lines = $derived<Line[]>([
		{
			tone: 'info',
			title: incoming ? m.sales_review_amount_in() : m.sales_review_amount_out(),
			value: formatETB(row.amount),
			note:
				row.withheld > 0
					? m.sales_review_amount_withheld({ amount: formatETB(row.withheld) })
					: m.sales_review_amount_note()
		},
		{
			tone: 'info',
			title: incoming ? m.sales_review_paid_into() : m.sales_review_paid_from(),
			value: [row.method ?? m.sales_not_said(), row.methodAccount].filter(Boolean).join(' · '),
			note: isCash
				? m.sales_review_cash_note()
				: row.methodAccount
					? m.sales_review_account_note()
					: m.sales_review_no_account_note()
		},
		{
			tone: row.reference ? 'ok' : 'info',
			title: m.sales_review_reference(),
			value: row.reference ?? m.sales_review_not_given(),
			note: row.reference ? m.sales_review_reference_note() : m.sales_review_no_reference_note()
		},
		{
			tone: row.flags.futureDate ? 'warn' : 'ok',
			title: m.sales_review_date(),
			value: ethiopianDay(row.occurredOn),
			note: row.flags.futureDate
				? m.sales_review_future_date({ when: ethiopianDateTime(row.createdAt) })
				: m.sales_review_recorded_when({
						when: ethiopianDateTime(row.createdAt),
						name: row.recordedBy ?? '—'
					})
		},
		{
			tone: row.flags.sameFile || row.flags.noFile ? 'warn' : row.fileCount ? 'ok' : 'info',
			title: m.sales_review_picture(),
			value: row.flags.sameFile
				? m.sales_review_seen_before()
				: row.fileCount
					? m.sales_review_not_seen()
					: m.sales_review_none_attached(),
			note: row.flags.sameFile
				? m.sales_review_same_file_note()
				: row.flags.noFile
					? m.sales_review_no_file_note()
					: undefined
		},
		{
			tone: 'info',
			title: incoming ? m.sales_review_from() : m.sales_review_to(),
			value: row.party ?? '—',
			note: row.description ?? undefined
		}
	]);

	const canOpenTx = $derived(kit.canOpen('/dashboard/transactions/1'));
	const canOpenDoc = $derived(kit.canOpen('/dashboard/stock/documents/1'));
	const statusWord = (o: { status: string; rejected: boolean }) =>
		o.rejected
			? m.sales_review_status_rejected()
			: o.status === 'verified'
				? m.sales_tx_status_verified()
				: o.status === 'void'
					? m.sales_tx_status_void()
					: m.sales_review_status_waiting();
</script>

{#if row.mine && row.status === 'recorded'}
	<p
		class="mb-3 flex gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm dark:border-amber-700 dark:bg-amber-950/40"
	>
		<TriangleAlert class="size-5 shrink-0 text-amber-600" aria-hidden="true" />
		{row.canDecide ? m.sales_review_yours_owner() : m.sales_review_yours()}
	</p>
{/if}

<ul class="grid gap-2">
	{#each lines as l (l.title)}
		<li
			class="flex gap-3 rounded-lg border p-3 {l.tone === 'warn'
				? 'border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/40'
				: ''}"
		>
			{#if l.tone === 'warn'}
				<TriangleAlert class="mt-0.5 size-5 shrink-0 text-amber-600" aria-hidden="true" />
			{:else if l.tone === 'ok'}
				<CircleCheck class="mt-0.5 size-5 shrink-0 text-green-600" aria-hidden="true" />
			{:else}
				<Info class="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
			{/if}
			<div class="min-w-0">
				<p class="text-xs text-muted-foreground">{l.title}</p>
				<p class="text-lg font-semibold break-all tabular-nums">{l.value}</p>
				{#if l.note}<p class="text-sm text-muted-foreground">{l.note}</p>{/if}
			</div>
		</li>
	{/each}
</ul>

{#if row.sameFileAs.length}
	<div class="mt-3 rounded-lg border p-3 text-sm">
		<p class="font-medium">{m.sales_review_also_on()}</p>
		<ul class="mt-1 grid gap-1">
			{#each row.sameFileAs as other (other.transactionId)}
				<li>
					{#if canOpenTx}<a
							class="underline"
							href={resolve('/dashboard/transactions/[id]', { id: String(other.transactionId) })}
							>#{other.transactionId}</a
						>{:else}#{other.transactionId}{/if}
					— {statusWord(other)}, {ethiopianDay(other.occurredOn)}
				</li>
			{/each}
		</ul>
	</div>
{/if}

{#if row.documentNumber}
	<p class="mt-3 text-sm text-muted-foreground">
		{m.sales_review_for_document({
			kind: DOCUMENT_LABELS[row.documentType as keyof typeof DOCUMENT_LABELS] ?? ''
		})}
		{#if canOpenDoc && row.documentId}<a
				class="underline"
				href={resolve('/dashboard/stock/documents/[id]', { id: String(row.documentId) })}
				>{row.documentNumber}</a
			>{:else}{row.documentNumber}{/if}
	</p>
{/if}
