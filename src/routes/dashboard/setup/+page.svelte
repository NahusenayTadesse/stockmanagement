<script lang="ts">
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import FeatureQuestionnaire from '@nahu/admin-kit/components/features/FeatureQuestionnaire.svelte';
	import { FEATURES_WITH_ICONS } from '$lib/featureIcons';
	import { QUESTIONS } from '$lib/features';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();
</script>

<div class="mx-auto flex w-full max-w-2xl flex-col gap-6 py-4">
	<PageHeader title={m.features_setup_title()} description={m.features_setup_intro()} />
	<FeatureQuestionnaire
		catalog={FEATURES_WITH_ICONS}
		questions={QUESTIONS}
		enabled={data.features}
		answers={data.answers}
	/>
</div>
