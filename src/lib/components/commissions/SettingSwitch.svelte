<script lang="ts">
	import { Switch } from '@nahu/admin-kit/components/ui/switch/index.js';

	/**
	 * One yes/no setting as a row: what it does on the left, in a sentence, and the switch on the
	 * right — as on Settings → Features. Posts `name` as "on" when switched on.
	 */
	let {
		name,
		label,
		hint = undefined,
		checked = $bindable(false),
		disabled = false
	}: {
		name: string;
		label: string;
		hint?: string;
		checked?: boolean;
		disabled?: boolean;
	} = $props();
</script>

<div class="flex items-start justify-between gap-4 rounded-md border px-3 py-3">
	<div class="flex min-w-0 flex-col gap-1">
		<label for="setting-{name}" class="text-sm font-medium">{label}</label>
		{#if hint}<p class="text-xs text-muted-foreground">{hint}</p>{/if}
	</div>
	<Switch id="setting-{name}" bind:checked {disabled} />
	{#if checked}<input type="hidden" {name} value="on" />{/if}
</div>
