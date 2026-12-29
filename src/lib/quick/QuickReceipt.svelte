<script lang="ts">
	import Camera from '@lucide/svelte/icons/camera';
	import FileText from '@lucide/svelte/icons/file-text';
	import Loader from '@lucide/svelte/icons/loader';
	import Upload from '@lucide/svelte/icons/upload';
	import X from '@lucide/svelte/icons/x';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { compressImage } from '@nahu/admin-kit/imageCompression';
	import { ATTACHMENT_TYPES, MAX_ATTACHMENT_BYTES } from '$lib/schemas/transactions';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * The bank's receipt for a transfer, kept with the sale. Optional: a photo taken now with the
	 * camera, or a screenshot or PDF already on the phone. Pictures are shrunk to about 1 MB, so
	 * they are light to keep and to send over a poor line.
	 */
	let { file = $bindable(null) }: { file?: File | null } = $props();

	let camera = $state<HTMLInputElement>();
	let upload = $state<HTMLInputElement>();
	let busy = $state(false);
	let problem = $state('');

	const isImage = $derived(Boolean(file?.type.startsWith('image/')));
	const preview = $derived(file && isImage ? URL.createObjectURL(file) : null);
	// The picture's address is let go once another is chosen, or this goes.
	$effect(() => {
		const url = preview;
		return () => {
			if (url) URL.revokeObjectURL(url);
		};
	});

	async function choose(input: HTMLInputElement | undefined) {
		const picked = input?.files?.[0];
		if (input) input.value = '';
		if (!picked) return;
		problem = '';
		if (!ATTACHMENT_TYPES.includes(picked.type)) {
			problem = m.sales_file_types();
			return;
		}
		busy = true;
		let ready = picked;
		try {
			if (picked.type !== 'application/pdf') ready = await compressImage(picked);
		} catch {
			ready = picked;
		} finally {
			busy = false;
		}
		if (ready.size > MAX_ATTACHMENT_BYTES) {
			problem = m.sales_file_too_big();
			return;
		}
		file = ready;
	}
</script>

<div class="flex min-w-0 flex-col gap-2">
	<span class="text-sm">{m.quick_receipt_title()}</span>
	{#if file}
		<div class="flex min-w-0 items-center gap-2 rounded-md border bg-muted/30 p-2 text-sm">
			{#if preview}
				<img src={preview} alt="" class="size-12 shrink-0 rounded object-cover" />
			{:else}
				<FileText class="size-12 shrink-0 p-2 text-muted-foreground" aria-hidden="true" />
			{/if}
			<span class="min-w-0 flex-1 truncate" title={file.name}>{file.name}</span>
			<Button
				variant="ghost"
				size="icon"
				class="size-10 shrink-0"
				aria-label={m.sales_receipt_remove()}
				onclick={() => (file = null)}><X /></Button
			>
		</div>
	{:else}
		<div class="grid grid-cols-2 gap-2">
			<Button
				type="button"
				variant="outline"
				class="h-12"
				disabled={busy}
				onclick={() => camera?.click()}
			>
				{#if busy}<Loader class="animate-spin" />{:else}<Camera />{/if}
				{m.quick_receipt_photo()}
			</Button>
			<Button
				type="button"
				variant="outline"
				class="h-12"
				disabled={busy}
				onclick={() => upload?.click()}
			>
				<Upload />
				{m.quick_receipt_upload()}
			</Button>
		</div>
		<p class="text-xs text-muted-foreground">{m.quick_receipt_hint()}</p>
	{/if}
	<!-- No name on either input: the page holds the file and sends it with the sale. -->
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
		accept="image/*,application/pdf"
		tabindex="-1"
		aria-hidden="true"
		onchange={() => choose(upload)}
	/>
	{#if problem}<p class="text-sm text-destructive" role="alert">{problem}</p>{/if}
</div>
