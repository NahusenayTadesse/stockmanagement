<script lang="ts">
	import ZoomIn from '@lucide/svelte/icons/zoom-in';
	import ZoomOut from '@lucide/svelte/icons/zoom-out';
	import ExternalLink from '@lucide/svelte/icons/external-link';
	import FileText from '@lucide/svelte/icons/file-text';
	import ImageOff from '@lucide/svelte/icons/image-off';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { fileUrl } from '@nahu/admin-kit/files';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * A payment's receipt as large as the screen allows. Tap the picture for full size (scroll to
	 * read the small print: the transaction number, the account), tap again to fit. A PDF shows in
	 * the browser's own viewer. "Open" gives the file a tab of its own. With several files, the
	 * strip above switches between them. `height` caps it where it shares the screen.
	 */
	let {
		files,
		height = 'max-h-[70vh]'
	}: {
		files: { fileName: string; mimeType: string | null }[];
		height?: string;
	} = $props();

	let index = $state(0);
	let zoomed = $state(false);
	const shown = $derived(files[Math.min(index, files.length - 1)]);
	const isPdf = $derived(
		shown?.mimeType === 'application/pdf' || Boolean(shown?.fileName.toLowerCase().endsWith('.pdf'))
	);
	const url = $derived(shown ? fileUrl(shown.fileName) : '');
</script>

<div class="overflow-hidden rounded-xl border bg-muted/40 lg:self-start">
	<div class="flex flex-wrap items-center justify-between gap-2 border-b bg-background px-3 py-2">
		<div class="flex flex-wrap items-center gap-1">
			{#if files.length > 1}
				{#each files as file, i (file.fileName)}
					<Button
						size="sm"
						variant={i === index ? 'default' : 'outline'}
						onclick={() => {
							index = i;
							zoomed = false;
						}}>{m.sales_review_file_n({ n: i + 1 })}</Button
					>
				{/each}
			{:else}
				<span class="text-sm font-medium">{m.sales_review_receipt()}</span>
			{/if}
		</div>
		{#if shown}
			<div class="flex gap-2">
				{#if !isPdf}
					<Button size="sm" variant="outline" onclick={() => (zoomed = !zoomed)}>
						{#if zoomed}<ZoomOut /> {m.sales_review_fit()}{:else}<ZoomIn />
							{m.sales_review_full_size()}{/if}
					</Button>
				{/if}
				<!-- A stored file served by the file route, not a page. -->
				<!-- eslint-disable svelte/no-navigation-without-resolve -->
				<Button size="sm" variant="outline" href={url} target="_blank" rel="noopener">
					<ExternalLink />
					{m.sales_review_open()}
				</Button>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			</div>
		{/if}
	</div>
	{#if !shown}
		<div
			class="flex flex-col items-center justify-center gap-2 p-10 text-center text-muted-foreground"
		>
			<ImageOff class="size-10" aria-hidden="true" />
			<p class="text-sm">{m.sales_review_no_file()}</p>
		</div>
	{:else if isPdf}
		<object
			data={url}
			type="application/pdf"
			title={m.sales_review_receipt()}
			class="h-[70vh] w-full {height}"
		>
			<div class="flex flex-col items-center gap-2 p-6 text-sm">
				<FileText class="size-10 text-muted-foreground" aria-hidden="true" />
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<a class="underline" href={url} target="_blank" rel="noopener">{m.sales_review_open()}</a>
			</div>
		</object>
	{:else}
		<button
			type="button"
			class="block w-full {zoomed ? `${height} cursor-zoom-out overflow-auto` : 'cursor-zoom-in'}"
			onclick={() => (zoomed = !zoomed)}
			aria-label={zoomed ? m.sales_review_fit() : m.sales_review_full_size()}
		>
			<img
				src={url}
				alt={m.sales_review_receipt()}
				class={zoomed ? 'max-w-none' : `mx-auto ${height} w-full object-contain`}
			/>
		</button>
	{/if}
</div>
