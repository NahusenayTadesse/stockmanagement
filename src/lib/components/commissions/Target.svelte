<script lang="ts">
	import { formatETB } from '@nahu/admin-kit/global';
	import { m } from '$lib/paraglide/messages.js';

	/** This month's sales, and how far along the monthly target they are, as a bar. */
	let {
		sales,
		target,
		large = false
	}: { sales: number; target: number | null; large?: boolean } = $props();

	const percent = $derived(target ? Math.min(100, Math.round((sales / target) * 100)) : null);
</script>

<div class="flex min-w-32 flex-col gap-1">
	<span class="tabular-nums {large ? 'text-2xl font-semibold' : 'text-sm'}">{formatETB(sales)}</span
	>
	{#if target && percent !== null}
		<div
			class="h-2 w-full overflow-hidden rounded-full bg-muted"
			role="progressbar"
			aria-valuemin={0}
			aria-valuemax={100}
			aria-valuenow={percent}
			aria-label={m.commission_target_of({ target: formatETB(target) })}
		>
			<div
				class="h-full rounded-full {percent >= 100 ? 'bg-emerald-600' : 'bg-primary'}"
				style="width: {percent}%"
			></div>
		</div>
		<span class="text-xs text-muted-foreground">
			{percent >= 100
				? m.commission_target_reached()
				: m.commission_target_progress({ percent, target: formatETB(target) })}
		</span>
	{/if}
</div>
