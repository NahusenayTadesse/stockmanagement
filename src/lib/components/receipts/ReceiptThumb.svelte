<script lang="ts">
	import FileText from '@lucide/svelte/icons/file-text';
	import ImageOff from '@lucide/svelte/icons/image-off';
	import { fileUrl } from '@nahu/admin-kit/files';

	/**
	 * A payment's receipt, small, in its row: pressed, it opens on the review card (`onopen`). A PDF
	 * shows as an icon (a browser cannot draw one this small); no file, as a crossed-out picture.
	 */
	let {
		file,
		count = 0,
		label,
		onopen
	}: {
		file: { fileName: string; mimeType: string | null } | undefined;
		count?: number;
		label: string;
		onopen: () => void;
	} = $props();
	const isPdf = $derived(
		file?.mimeType === 'application/pdf' || Boolean(file?.fileName.toLowerCase().endsWith('.pdf'))
	);
</script>

<button
	type="button"
	class="relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md border bg-muted/40 hover:ring-2 hover:ring-ring focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
	onclick={(e) => {
		// The row is a link too; the picture opens the card instead.
		e.stopPropagation();
		onopen();
	}}
	aria-label={label}
>
	{#if !file}
		<ImageOff class="size-5 text-muted-foreground" aria-hidden="true" />
	{:else if isPdf}
		<FileText class="size-6 text-muted-foreground" aria-hidden="true" />
	{:else}
		<img src={fileUrl(file.fileName)} alt="" loading="lazy" class="size-full object-cover" />
	{/if}
	{#if count > 1}
		<span
			class="absolute end-0.5 bottom-0.5 rounded bg-background/90 px-1 text-[10px] leading-4 font-medium"
			>{count}</span
		>
	{/if}
</button>
