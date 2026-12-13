<script lang="ts">
	import Notice from '@nahu/admin-kit/components/Notice.svelte';
	import { Checkbox } from '@nahu/admin-kit/components/ui/checkbox/index.js';
	import { Input } from '@nahu/admin-kit/components/ui/input/index.js';
	import { Label } from '@nahu/admin-kit/components/ui/label/index.js';
	import { qty } from '$lib/format';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * A sale line asking for more than the system shows here. The shelf and the system do not
	 * always agree, and the sale should not wait for them to: the seller says they have the goods,
	 * and the missing quantity is added to stock as found, just before the sale takes it.
	 */
	let {
		id,
		name,
		unit,
		onHand,
		short,
		needed,
		unknown,
		trackExpiry,
		checked,
		add = $bindable(false),
		expiryDate = $bindable(''),
		compact = false
	}: {
		id: string;
		name: string;
		unit: string;
		/** What the system shows here, in the base unit. */
		onHand: number;
		/** What is missing, in the base unit (serials: how many numbers). */
		short: number;
		/** What the sale needs, in the base unit. Not used for serials. */
		needed: number;
		/** Serial numbers the system has never seen here. */
		unknown: string[];
		trackExpiry: boolean;
		/** The seller may post adjustments: nobody else checks it. */
		checked: boolean;
		add?: boolean;
		expiryDate?: string;
		/** The till's narrow cart. */
		compact?: boolean;
	} = $props();
</script>

<Notice tone="warning" class={compact ? 'p-2 text-xs' : ''}>
	<div class="flex flex-col gap-2">
		<span>
			{unknown.length
				? m.sales_missing_serials({ name, serials: unknown.join(', ') })
				: m.sales_missing_shows({ name, shown: qty(onHand, unit), selling: qty(needed, unit) })}
		</span>
		<div class="flex items-start gap-2">
			<Checkbox id="{id}-add" bind:checked={add} class="mt-0.5" />
			<Label for="{id}-add" class="leading-snug font-medium">
				{unknown.length
					? m.sales_missing_add_serials({ count: unknown.length })
					: m.sales_missing_add({ quantity: qty(short, unit) })}
			</Label>
		</div>
		{#if add && trackExpiry}
			<div class="flex flex-col gap-1">
				<Label for="{id}-expiry">{m.sales_missing_expiry()}</Label>
				<Input
					id="{id}-expiry"
					type="date"
					bind:value={expiryDate}
					required
					class={compact ? 'h-8 w-40' : 'w-48'}
				/>
			</div>
		{/if}
		{#if add}
			<span class="text-muted-foreground">
				{checked ? m.sales_missing_hint_trusted() : m.sales_missing_hint_review()}
			</span>
		{/if}
	</div>
</Notice>
