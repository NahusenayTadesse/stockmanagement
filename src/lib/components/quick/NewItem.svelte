<script lang="ts">
	import QuickCreate from '@nahu/admin-kit/formComponents/QuickCreate.svelte';
	import type { LookupField } from '@nahu/admin-kit/components/lookup/types';
	import type { Item } from '@nahu/admin-kit/global';
	import { useKit } from '@nahu/admin-kit/context';
	import { itemAdd } from '$lib/schemas/items';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * An item made from a delivery's item picker: goods that arrived before anyone entered them.
	 * Only what a new item needs — its name, price and unit, and the tracking the business uses; the
	 * code is numbered for it. Posts to the Items screen's own `add` action, so the rules are that
	 * screen's; the rest is filled in on the item's page later.
	 */
	let {
		units,
		defaults
	}: {
		units: { value: number; name: string }[];
		/** What a new item starts with (`newItemDefaults`). */
		defaults: {
			baseUomId: number;
			trackSerials: boolean;
			trackExpiry: boolean;
			trackLots: boolean;
		};
	} = $props();

	const kit = useKit();
	let dialog: QuickCreate;

	const fields = $derived<LookupField[]>([
		{ name: 'name', label: m.common_name(), type: 'text' },
		{ name: 'salePrice', label: m.stock_f_sale_price(), type: 'money', required: false },
		{
			name: 'baseUomId',
			label: m.stock_f_counted_in(),
			type: 'reference',
			options: 'baseUomId',
			picker: 'select'
		},
		...(kit.has('serials')
			? [
					{
						name: 'trackSerials',
						label: m.stock_f_track_serials(),
						type: 'checkbox',
						required: false
					} satisfies LookupField
				]
			: []),
		...(kit.has('lots')
			? [
					{
						name: 'trackExpiry',
						label: m.stock_f_track_expiry(),
						type: 'checkbox',
						required: false
					} satisfies LookupField
				]
			: [])
	]);

	export function open(typed = ''): Promise<Item | undefined> {
		return dialog.open({ ...defaults, name: typed });
	}
</script>

<QuickCreate
	bind:this={dialog}
	title={m.stock_new_item()}
	description={m.stock_new_item_hint()}
	action="/dashboard/items?/add"
	schema={itemAdd}
	{fields}
	options={{ baseUomId: units }}
	entity={m.stock_item()}
/>
