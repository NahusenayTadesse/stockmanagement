<script lang="ts">
	import PageSection from '@nahu/admin-kit/components/PageSection.svelte';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { ethiopianDateTime } from '@nahu/admin-kit/tableCells';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * A record's history as a timeline: who, when, and each field that moved from what to what.
	 * Built here from kit parts — the kit has no audit timeline. The entries come from
	 * `historyOf` (`$lib/server/history.ts`).
	 */
	type Entry = {
		id: number;
		at: Date;
		who: string;
		action: string;
		changes: { field: string; before: string; after: string }[];
	};
	let { entries }: { entries: Entry[] } = $props();

	/** The latest few at first: a record changed a hundred times does not need all of them. */
	const FIRST = 8;
	let all = $state(false);
	const shown = $derived(all ? entries : entries.slice(0, FIRST));

	const ACTIONS: Record<string, () => string> = {
		create: m.history_created,
		update: m.history_updated,
		delete: m.history_deleted,
		restore: m.history_restored
	};
</script>

<PageSection title={m.history_title()} hint={m.history_hint()}>
	{#if entries.length}
		<ol class="flex flex-col gap-4 border-l border-border pl-4">
			{#each shown as entry (entry.id)}
				<li class="relative">
					<span
						class="absolute top-1.5 -left-[1.3rem] size-2.5 rounded-full border-2 border-background bg-primary"
						aria-hidden="true"
					></span>
					<p class="text-sm">
						<span class="font-medium">{ACTIONS[entry.action]?.() ?? entry.action}</span>
						· {entry.who}
					</p>
					<p class="text-xs text-muted-foreground">{ethiopianDateTime(entry.at)}</p>
					{#if entry.changes.length}
						<ul class="mt-1 flex flex-col gap-0.5 text-sm">
							{#each entry.changes as change, i (i)}
								<li class="break-words">
									<span class="text-muted-foreground">{change.field}:</span>
									<span class="line-through opacity-70">{change.before}</span>
									→ <span>{change.after}</span>
								</li>
							{/each}
						</ul>
					{/if}
				</li>
			{/each}
		</ol>
		{#if !all && entries.length > FIRST}
			<Button variant="ghost" size="sm" class="mt-2" onclick={() => (all = true)}>
				{m.history_more({ count: entries.length - FIRST })}
			</Button>
		{/if}
	{:else}
		<p class="text-sm text-muted-foreground">{m.history_none()}</p>
	{/if}
</PageSection>
