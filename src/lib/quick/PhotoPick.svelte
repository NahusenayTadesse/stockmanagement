<script lang="ts">
	import Camera from '@lucide/svelte/icons/camera';
	import ImageIcon from '@lucide/svelte/icons/image';
	import Loader from '@lucide/svelte/icons/loader';
	import Upload from '@lucide/svelte/icons/upload';
	import X from '@lucide/svelte/icons/x';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { photoUrl, shrinkPhoto } from './photo';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * A picture for an item: taken now with the camera, or chosen from the phone. Optional. Shown
	 * as a small preview, with the one already stored (`stored`) when there is one. A new choice is
	 * shrunk first and handed back through `file` (or `onChosen`, for a screen that sends it at once).
	 */
	let {
		file = $bindable(null),
		stored = null,
		compact = false,
		onChosen
	}: {
		file?: File | null;
		/** The item's stored photo, shown until another is chosen. */
		stored?: string | null;
		/** Just the two buttons beside a thumbnail, for a form that is already long. */
		compact?: boolean;
		onChosen?: (file: File) => void;
	} = $props();

	let camera = $state<HTMLInputElement>();
	let upload = $state<HTMLInputElement>();
	let busy = $state(false);

	const preview = $derived(file ? URL.createObjectURL(file) : stored ? photoUrl(stored) : null);
	// A picture's temporary address is let go once another is chosen, or this goes.
	$effect(() => {
		const url = file ? preview : null;
		return () => {
			if (url) URL.revokeObjectURL(url);
		};
	});

	async function choose(input: HTMLInputElement | undefined) {
		const picked = input?.files?.[0];
		if (input) input.value = '';
		if (!picked) return;
		busy = true;
		try {
			const ready = await shrinkPhoto(picked);
			file = ready;
			onChosen?.(ready);
		} finally {
			busy = false;
		}
	}
</script>

<div class="flex min-w-0 flex-col gap-2">
	{#if !compact}<span class="text-sm">{m.quick_photo_title()}</span>{/if}
	<div class="flex min-w-0 items-center gap-3">
		<div
			class="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted text-muted-foreground"
		>
			{#if preview}
				<img src={preview} alt="" class="size-full object-cover" />
			{:else}
				<ImageIcon class="size-6" aria-hidden="true" />
			{/if}
		</div>
		<div class="grid min-w-0 flex-1 grid-cols-1 gap-2">
			<Button
				type="button"
				variant="outline"
				class="h-auto min-h-10 min-w-0 justify-start py-2 text-left whitespace-normal"
				disabled={busy}
				onclick={() => camera?.click()}
			>
				{#if busy}<Loader class="animate-spin" />{:else}<Camera />{/if}
				{m.quick_photo_take()}
			</Button>
			<Button
				type="button"
				variant="outline"
				class="h-auto min-h-10 min-w-0 justify-start py-2 text-left whitespace-normal"
				disabled={busy}
				onclick={() => upload?.click()}
			>
				<Upload />
				{m.quick_photo_upload()}
			</Button>
		</div>
		{#if file}
			<Button
				type="button"
				variant="ghost"
				size="icon"
				class="size-10 shrink-0"
				aria-label={m.quick_photo_remove()}
				onclick={() => (file = null)}><X /></Button
			>
		{/if}
	</div>
	<!-- No name on either input: the page holds the file and sends it with the item. -->
	<input
		bind:this={camera}
		type="file"
		class="hidden"
		accept="image/*"
		capture="environment"
		tabindex="-1"
		aria-hidden="true"
		onchange={() => choose(camera)}
	/>
	<input
		bind:this={upload}
		type="file"
		class="hidden"
		accept="image/*"
		tabindex="-1"
		aria-hidden="true"
		onchange={() => choose(upload)}
	/>
</div>
