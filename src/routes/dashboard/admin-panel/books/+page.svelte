<script lang="ts">
	import { resolve } from '$app/paths';
	import Lock from '@lucide/svelte/icons/lock';
	import LockOpen from '@lucide/svelte/icons/lock-open';
	import CircleCheck from '@lucide/svelte/icons/circle-check';
	import CircleAlert from '@lucide/svelte/icons/circle-alert';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import PageSection from '@nahu/admin-kit/components/PageSection.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import ConfirmAction from '@nahu/admin-kit/components/ConfirmAction.svelte';
	import { useKit } from '@nahu/admin-kit/context';
	import FilterBar from '$lib/components/filters/FilterBar.svelte';
	import FilterSelect from '$lib/components/filters/FilterSelect.svelte';
	import { ethiopianDay } from '$lib/format';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();
	const kit = useKit();

	/** What is unfinished in the chosen month, each with the screen that finishes it. */
	const work = $derived(
		data.work
			? [
					{
						count: data.work.unchecked,
						text: m.books_unchecked({ count: data.work.unchecked }),
						href: '/dashboard/transactions/verify' as const
					},
					{
						count: data.work.drafts,
						text: m.books_drafts({ count: data.work.drafts }),
						href: '/dashboard/stock/documents' as const
					},
					{
						count: data.work.waiting,
						text: m.books_waiting({ count: data.work.waiting }),
						href: '/dashboard/approvals' as const
					}
				].filter((w) => w.count > 0)
			: []
	);
</script>

<div class="flex flex-col gap-6">
	<PageHeader title={m.books_title()} description={m.books_intro()} />

	<Notice tone={data.until ? 'success' : 'info'}>
		{data.until ? m.books_state_closed({ date: ethiopianDay(data.until) }) : m.books_state_open()}
		{#snippet actions()}
			{#if data.until && data.lastClosedName}
				<ConfirmAction
					action="?/reopen"
					label={m.books_reopen_last({ month: data.lastClosedName })}
					icon={LockOpen}
					variant="outline"
					title={m.books_reopen_title({ month: data.lastClosedName })}
					description={m.books_reopen_desc()}
				/>
			{/if}
		{/snippet}
	</Notice>

	{#if data.selected}
		<FilterBar submitLabel={m.books_check()}>
			<FilterSelect
				name="month"
				label={m.books_month()}
				value={data.selected.value}
				options={data.months}
				anyLabel={null}
			/>
		</FilterBar>

		<PageSection
			title={m.books_before_title({ month: data.selected.name })}
			hint={m.books_before_text()}
		>
			<div class="flex flex-col gap-4">
				{#if work.length}
					<ul class="flex flex-col gap-2">
						{#each work as w (w.href)}
							<li class="flex items-center gap-2 text-sm">
								<CircleAlert class="size-4 shrink-0 text-amber-600" />
								{#if kit.canOpen(w.href)}
									<a class="underline underline-offset-4" href={resolve(w.href)}>{w.text}</a>
								{:else}
									<span>{w.text}</span>
								{/if}
							</li>
						{/each}
					</ul>
				{:else}
					<p class="flex items-center gap-2 text-sm">
						<CircleCheck class="size-4 shrink-0 text-green-600" />
						{m.books_all_done()}
					</p>
				{/if}
				<div>
					<ConfirmAction
						action="?/close"
						label={m.books_close({ month: data.selected.name })}
						icon={Lock}
						title={m.books_close_title({ month: data.selected.name })}
						description={m.books_close_desc({ date: ethiopianDay(data.selected.value) })}
						fields={{ until: data.selected.value }}
					/>
				</div>
			</div>
		</PageSection>
	{:else}
		<Notice tone="info">{m.books_none_closable()}</Notice>
	{/if}
</div>
