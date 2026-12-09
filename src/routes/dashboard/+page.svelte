<script lang="ts">
	import AppLauncher from '@nahu/admin-kit/components/apps/AppLauncher.svelte';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import GettingStarted from '$lib/components/help/GettingStarted.svelte';
	import { resolve } from '$app/paths';
	import ListChecks from '@lucide/svelte/icons/list-checks';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();

	/** A guide still being worked through comes first; once every step is done it waits below. */
	const guideFirst = $derived(
		Boolean(data.guide && data.guide.completed < data.guide.steps.length)
	);
</script>

<div class="flex flex-col gap-8">
	<PageHeader
		title={data.organization?.name ?? ''}
		tabTitle={m.common_dashboard()}
		description={m.admin_home_apps_intro()}
	/>

	{#if data.setupPending}
		<Notice>
			<div class="flex flex-wrap items-center justify-between gap-3">
				<span>{m.features_setup_pending()}</span>
				<Button href={resolve('/dashboard/setup')} size="sm">
					<ListChecks />{m.features_setup_start()}
				</Button>
			</div>
		</Notice>
	{/if}

	{#if data.guide && guideFirst}<GettingStarted guide={data.guide} />{/if}

	<AppLauncher badges={data.badges} />

	{#if data.urgent.length}
		<section class="flex flex-col gap-3" aria-labelledby="attention-title">
			<h2 id="attention-title">{m.admin_attention()}</h2>
			<ul class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
				{#each data.urgent as task (task.href)}
					<li>
						<a
							class="flex h-full items-center justify-between gap-3 rounded-lg border bg-card p-4 transition hover:bg-accent {task.tone ===
							'danger'
								? 'border-destructive/50'
								: 'border-amber-500/50'}"
							href={task.href}
						>
							<span>{task.title}</span>
							{#if task.count != null}<strong class="text-2xl tabular-nums">{task.count}</strong
								>{/if}
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

	{#if data.guide && !guideFirst}<GettingStarted guide={data.guide} />{/if}
</div>
