<script lang="ts">
	let { text }: { text: string | null } = $props();
</script>

<span class="block max-w-80 min-w-36 break-words whitespace-normal" title={text ?? undefined}
	>{text ?? ''}</span
>
