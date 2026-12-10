<script lang="ts">
	import Paperclip from '@lucide/svelte/icons/paperclip';
	import FileText from '@lucide/svelte/icons/file-text';
	import Loader from '@lucide/svelte/icons/loader';
	import X from '@lucide/svelte/icons/x';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { compressImage } from '@nahu/admin-kit/imageCompression';
	import { holdSubmit } from '@nahu/admin-kit/forms/holdSubmit';
	import { ATTACHMENT_TYPES, MAX_ATTACHMENT_BYTES } from '$lib/schemas/transactions';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * "Attach the screenshot" for a payment typed into a plain form (Record a sale, the till): a
	 * small button that opens the camera or the files, then the chosen picture with a ✕. Images are
	 * shrunk to about 1MB first, as the kit's FileUpload does.
	 *
	 * The input has no name: the page holds the file (`bind:file`) and posts it as `receipt_<n>`,
	 * the payment line it belongs to, so taking a line away cannot move its screenshot onto another.
	 */
	let {
		// No fallback: the till binds slots of an array that start out empty.
		file = $bindable(),
		label = m.sales_receipt_attach(),
		id = undefined
	}: {
		file?: File | null;
		label?: string;
		id?: string;
	} = $props();

	let input = $state<HTMLInputElement>();
	let busy = $state(false);
	let problem = $state('');

	const isImage = $derived(Boolean(file?.type.startsWith('image/')));
	const preview = $derived(file && isImage ? URL.createObjectURL(file) : null);
	// The picture's address is let go once another is chosen, or the picker goes.
	$effect(() => {
		const url = preview;
		return () => {
			if (url) URL.revokeObjectURL(url);
		};
	});

	// No sale while the picture is being shrunk: it would go without it.
	$effect(() => {
		if (busy) return holdSubmit(input?.closest('form'));
	});

	async function choose(list: FileList | null) {
		const picked = list?.[0];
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

<div class="flex flex-col gap-1">
	{#if file}
		<div class="flex items-center gap-2 rounded-md border bg-muted/30 p-1.5 text-sm">
			{#if preview}
				<img src={preview} alt="" class="size-9 shrink-0 rounded object-cover" />
			{:else}
				<FileText class="size-9 shrink-0 p-1.5 text-muted-foreground" aria-hidden="true" />
			{/if}
			<span class="min-w-0 flex-1 truncate" title={file.name}>{file.name}</span>
			<Button
				variant="ghost"
				size="icon"
				class="size-8"
				aria-label={m.sales_receipt_remove()}
				onclick={() => (file = null)}><X /></Button
			>
		</div>
	{:else}
		<Button
			type="button"
			variant="outline"
			size="sm"
			class="justify-start"
			{id}
			disabled={busy}
			onclick={() => input?.click()}
		>
			{#if busy}<Loader class="animate-spin" />{m.sales_receipt_preparing()}{:else}<Paperclip
				/>{label}{/if}
		</Button>
	{/if}
	<input
		bind:this={input}
		type="file"
		class="hidden"
		accept="image/*,application/pdf"
		tabindex="-1"
		aria-hidden="true"
		onchange={(e) => choose(e.currentTarget.files)}
	/>
	{#if problem}<p class="text-sm text-destructive" role="alert">{problem}</p>{/if}
</div>
