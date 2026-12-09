<script lang="ts">
	import { resolve } from '$app/paths';
	import ListChecks from '@lucide/svelte/icons/list-checks';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import FeatureSettings from '@nahu/admin-kit/components/features/FeatureSettings.svelte';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { FEATURES_WITH_ICONS } from '$lib/featureIcons';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();
</script>

<div class="mx-auto flex w-full max-w-3xl flex-col gap-6">
	<PageHeader title={m.features_title()} description={m.features_intro()}>
		{#snippet actions()}
			<Button variant="outline" href={resolve('/dashboard/setup')}>
				<ListChecks />{m.features_retake()}
			</Button>
		{/snippet}
	</PageHeader>

	<Notice>{m.features_core()}</Notice>

	<div data-tour="features-list">
		<FeatureSettings
			catalog={FEATURES_WITH_ICONS}
			enabled={data.features}
			impact={data.impact}
			readonly={!data.canManage}
		/>
	</div>
</div>
