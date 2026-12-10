<script lang="ts">
	import { resolve } from '$app/paths';
	import ListChecks from '@lucide/svelte/icons/list-checks';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import FeatureSettings from '@nahu/admin-kit/components/features/FeatureSettings.svelte';
	import ActionForm from '@nahu/admin-kit/formComponents/ActionForm.svelte';
	import SelectComp from '@nahu/admin-kit/formComponents/SelectComp.svelte';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { Checkbox } from '@nahu/admin-kit/components/ui/checkbox/index.js';
	import { Label } from '@nahu/admin-kit/components/ui/label/index.js';
	import * as Card from '@nahu/admin-kit/components/ui/card/index.js';
	import { useKit } from '@nahu/admin-kit/context';
	import { FEATURES_WITH_ICONS } from '$lib/featureIcons';
	import { m } from '$lib/paraglide/messages.js';

	let { data } = $props();
	const kit = useKit();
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

	<Card.Root>
		<Card.Header>
			<Card.Title>{m.features_item_defaults()}</Card.Title>
			<Card.Description>{m.features_item_defaults_intro()}</Card.Description>
		</Card.Header>
		<Card.Content>
			<ActionForm action="?/itemDefaults" reset={false} class="flex flex-col gap-4">
				<div class="flex max-w-sm flex-col gap-2">
					<Label for="default-unit">{m.features_item_defaults_unit()}</Label>
					<SelectComp
						id="default-unit"
						name="baseUomId"
						label={m.features_item_defaults_unit()}
						items={[{ value: 0, name: m.features_item_defaults_unit_usual() }, ...data.units]}
						value={data.itemDefaults.baseUomId ?? 0}
						disabled={!data.canManage}
					/>
				</div>
				{#if kit.has('serials')}
					<Label class="flex items-center gap-2 font-normal">
						<Checkbox
							name="trackSerials"
							checked={Boolean(data.itemDefaults.trackSerials)}
							disabled={!data.canManage}
						/>
						{m.features_item_defaults_serials()}
					</Label>
				{/if}
				{#if kit.has('lots')}
					<Label class="flex items-center gap-2 font-normal">
						<Checkbox
							name="trackExpiry"
							checked={Boolean(data.itemDefaults.trackExpiry)}
							disabled={!data.canManage}
						/>
						{m.features_item_defaults_expiry()}
					</Label>
				{/if}
				{#if data.canManage}
					<Button type="submit" class="self-start">{m.features_item_defaults_save()}</Button>
				{/if}
			</ActionForm>
		</Card.Content>
	</Card.Root>
</div>
