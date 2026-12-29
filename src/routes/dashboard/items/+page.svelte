<script lang="ts">
	import { useRowLink } from '$lib/rowLink';
	import ActionForm from '@nahu/admin-kit/formComponents/ActionForm.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import LookupSection from '@nahu/admin-kit/components/lookup/LookupSection.svelte';
	import type { LookupField, LookupRow } from '@nahu/admin-kit/components/lookup/types';
	import BulkActions from '$lib/components/BulkActions.svelte';
	import { activeActions, deleteAction } from '$lib/bulk';
	import { itemAdd, itemEdit, STORAGE_CHOICES, TAX_CODE_CHOICES } from '$lib/schemas/items';
	import { extraColumns, tracking } from './columns';
	import { itemFieldOn } from '$lib/itemFields';
	import { ACTIVE_LABELS } from '$lib/table';
	import { useKit } from '@nahu/admin-kit/context';
	import NewCategory from '$lib/components/quick/NewCategory.svelte';
	import NewUnit from '$lib/components/quick/NewUnit.svelte';
	import NewSupplier from '$lib/components/quick/NewSupplier.svelte';
	import { resolve } from '$app/paths';
	import Barcode from '@lucide/svelte/icons/barcode';
	import { getLocale } from '$lib/paraglide/runtime';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import Plus from '@lucide/svelte/icons/plus';
	import SimpleItemAdd from '$lib/components/items/SimpleItemAdd.svelte';

	let { data } = $props();
	const rowLink = useRowLink();

	/*
	 * A category, unit or supplier missing from the item form is made from its picker, without
	 * leaving the form — for whoever may add one on its own screen.
	 */
	const kit = useKit();
	let newCategory = $state<NewCategory>();
	let newUnit = $state<NewUnit>();
	let newSupplier = $state<NewSupplier>();
	let adding = $state(false);
	const canAddCategory = $derived(kit.canOpen('/dashboard/admin-panel/categories'));
	const canAddUnit = $derived(kit.canOpen('/dashboard/admin-panel/units'));
	const canAddSupplier = $derived(Boolean(data.canManage && data.supplierForm));

	const flag = (name: string, label: string, more = true): LookupField => ({
		name,
		label,
		type: 'checkbox',
		required: false,
		inTable: false,
		more,
		trueLabel: m.common_yes(),
		falseLabel: m.common_no()
	});

	/*
	 * The short form is what every item needs — a name, a price, a unit, and the tracking the
	 * business uses; the rest folds under "More details". A field of a feature the business has
	 * off is left out altogether (`$lib/itemFields`); the server keeps what an item had in it.
	 */
	const fields = $derived<LookupField[]>(
		(
			[
				{ name: 'name', label: m.common_name(), type: 'text' },
				{
					name: 'salePrice',
					// "Before VAT" only for a business that charges it; for the rest it is just the price.
					label: data.vatRegistered ? m.stock_f_sale_price_vat() : m.stock_f_sale_price(),
					type: 'money',
					required: false
				},
				{
					name: 'baseUomId',
					label: m.stock_f_counted_in(),
					type: 'reference',
					options: 'unitList',
					display: 'unit',
					picker: 'images',
					create: canAddUnit ? async (typed) => newUnit?.open(typed) : undefined
				},
				{
					name: 'categoryId',
					label: m.stock_col_category(),
					type: 'reference',
					options: 'categoryList',
					display: 'category',
					picker: 'images',
					required: false,
					create: canAddCategory ? async (typed) => newCategory?.open(typed) : undefined
				},
				{ name: 'image', label: m.stock_f_image(), type: 'image', required: false },
				flag('trackSerials', m.stock_f_track_serials(), false),
				flag('trackExpiry', m.stock_f_track_expiry(), false),
				{
					name: 'warrantyMonths',
					label: m.stock_f_warranty(),
					type: 'number',
					required: false,
					inTable: false
				},
				{
					name: 'sku',
					label: m.stock_f_code_sku(),
					type: 'text',
					required: false,
					placeholder: m.stock_f_code_auto(),
					more: true
				},
				// The Amharic name shows as a column when the interface is in Amharic.
				{
					name: 'nameAm',
					label: m.stock_f_name_am(),
					type: 'text',
					required: false,
					inTable: getLocale() === 'am',
					more: true
				},
				{
					name: 'supplierId',
					label: m.stock_f_main_supplier(),
					type: 'reference',
					options: 'supplierList',
					display: 'supplier',
					picker: 'images',
					required: false,
					more: true,
					create: canAddSupplier ? async (typed) => newSupplier?.open(typed) : undefined
				},
				{
					name: 'variantLabel',
					label: m.stock_f_variant(),
					type: 'text',
					required: false,
					more: true
				},
				{
					name: 'parentItemId',
					label: m.stock_f_variant_of(),
					type: 'reference',
					options: 'parentList',
					display: 'parent',
					picker: 'images',
					required: false,
					inTable: false,
					more: true
				},
				{
					name: 'reorderLevel',
					label: m.stock_f_reorder(),
					type: 'number',
					required: false,
					inTable: false,
					more: true
				},
				{
					name: 'taxCode',
					label: m.stock_f_vat(),
					type: 'select',
					choices: TAX_CODE_CHOICES,
					inTable: false,
					more: true
				},
				{
					name: 'totRate',
					label: m.stock_f_tot(),
					type: 'number',
					required: false,
					inTable: false,
					more: true
				},
				{
					name: 'weightKg',
					label: m.stock_f_weight(),
					type: 'number',
					required: false,
					inTable: false,
					more: true
				},
				{
					name: 'storageCondition',
					label: m.stock_f_storage(),
					type: 'select',
					choices: STORAGE_CHOICES,
					inTable: false,
					more: true
				},
				flag('stockTracked', m.stock_f_stock_tracked()),
				flag('isKit', m.stock_f_is_kit()),
				flag('trackLots', m.stock_f_track_lots()),
				flag('sellable', m.stock_f_sold()),
				flag('purchasable', m.stock_f_bought()),
				flag('consumable', m.stock_f_consumable()),
				flag('leasable', m.stock_f_rented()),
				flag('perishable', m.stock_f_perishable()),
				flag('prescriptionOnly', m.stock_f_prescription()),
				flag('controlledSubstance', m.stock_f_controlled()),
				{
					name: 'description',
					label: m.stock_f_description(),
					type: 'textarea',
					rows: 3,
					required: false,
					inTable: false,
					more: true
				},
				{ name: 'status', label: m.common_status(), type: 'boolean', more: true }
			] satisfies LookupField[]
		).filter((f) => itemFieldOn(f.name, (feature) => kit.has(feature)))
	);

	/** How each item is tracked, worked out once so the list can search and filter on it. */
	const rows = $derived(
		data.rows.map((row) => ({ ...row, tracking: tracking(row, (f) => kit.has(f)) }))
	);

	/** Ticked items, for switching many on or off at once (and deleting, for a super admin). */
	// Bound only for someone who may change items: the kit adds the tick-box column for a list.
	// svelte-ignore state_referenced_locally
	let selected = $state<LookupRow[] | undefined>(data.canManage ? [] : undefined);
	const bulkActions = $derived([
		...activeActions<LookupRow>(),
		...(data.isSuperAdmin ? [deleteAction<LookupRow>()] : [])
	]);

	const options = $derived({
		categoryId: data.categoryList,
		baseUomId: data.unitList,
		supplierId: data.supplierList,
		parentItemId: data.parentList
	});
</script>

<div class="flex flex-col gap-4">
	<PageHeader
		title={m.stock_items_count({ count: data.rows.length })}
		tabTitle={m.common_items()}
		description={m.stock_items_intro()}
	>
		{#snippet actions()}
			{#if data.canManage && data.simpleAdd}
				<Button size="lg" class="h-11 px-5 text-base" onclick={() => (adding = true)}>
					<Plus class="size-5" />
					{m.quick_add_item()}
				</Button>
			{/if}
			{#if kit.canOpen('/dashboard/items/labels')}
				<Button
					variant="outline"
					size="sm"
					href={resolve('/dashboard/items/labels')}
					data-tour="items-labels"
				>
					<Barcode class="size-4" />
					{m.stock_print_labels()}
				</Button>
			{/if}
			{#if data.canManage && data.withoutBarcode && kit.has('barcodes')}
				<ActionForm action="?/generateBarcodes">
					<Button type="submit" variant="outline" size="sm">
						{m.stock_give_barcodes({ count: data.withoutBarcode })}
					</Button>
				</ActionForm>
			{/if}
		{/snippet}
	</PageHeader>
	<!-- Outside the item dialog, which is the kit's: they open over it from its pickers. -->
	{#if canAddCategory}<NewCategory bind:this={newCategory} />{/if}
	{#if canAddUnit}<NewUnit bind:this={newUnit} />{/if}
	{#if canAddSupplier}<NewSupplier bind:this={newSupplier} />{/if}
	{#if data.simpleAdd && data.canManage}
		<SimpleItemAdd
			bind:open={adding}
			units={data.unitList}
			places={data.places}
			defaultUnit={Number(data.addForm.data.baseUomId) || undefined}
		/>
	{/if}
	<div data-tour="items-list" class:simple-add={data.simpleAdd && data.canManage}>
		<LookupSection
			config={{
				entity: m.stock_item(),
				plural: m.common_items(),
				fields,
				extraColumns,
				// The short add dialog above replaces the kit's, for a business on the Quick store.
				fixedRows: data.simpleAdd && data.canManage
			}}
			{rows}
			addForm={data.addForm}
			editForm={data.editForm}
			canDelete={data.isSuperAdmin}
			{options}
			actions={{ add: '?/add', edit: '?/edit', delete: '?/delete' }}
			schemas={{ add: itemAdd, edit: itemEdit }}
			readonly={!data.canManage}
			bind:selected
			table={{
				search: true,
				facetKeys: ['category', 'supplier', 'tracking', 'status'],
				facetLabels: {
					category: m.stock_col_category(),
					supplier: m.stock_f_main_supplier(),
					tracking: m.stock_tracking()
				},
				facetValueLabels: { status: ACTIVE_LABELS },
				tabs: 'status',
				charts: true,
				rowHref: (row) => rowLink('item', row.id)
			}}
		>
			{#snippet aboveTable()}
				{#if selected}<BulkActions bind:selected actions={bulkActions} />{/if}
			{/snippet}
		</LookupSection>
	</div>
</div>

<style>
	/* The kit's own "Add Item" button, replaced by the short dialog in the header. */
	.simple-add > :global(div > [data-slot='dialog-trigger']:first-child) {
		display: none;
	}
</style>
