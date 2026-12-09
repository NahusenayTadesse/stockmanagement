<script lang="ts">
	import ActionForm from '@nahu/admin-kit/formComponents/ActionForm.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import LookupSection from '@nahu/admin-kit/components/lookup/LookupSection.svelte';
	import type { LookupField } from '@nahu/admin-kit/components/lookup/types';
	import { itemAdd, itemEdit, STORAGE_CHOICES, TAX_CODE_CHOICES } from '$lib/schemas/items';
	import { extraColumns } from './columns';
	import { useKit } from '@nahu/admin-kit/context';
	import NewCategory from '$lib/components/quick/NewCategory.svelte';
	import NewUnit from '$lib/components/quick/NewUnit.svelte';
	import NewSupplier from '$lib/components/quick/NewSupplier.svelte';
	import { resolve } from '$app/paths';
	import Barcode from '@lucide/svelte/icons/barcode';
	import { getLocale } from '$lib/paraglide/runtime';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';

	let { data } = $props();

	/*
	 * A category, unit or supplier missing from the item form is made from its picker, without
	 * leaving the form — for whoever may add one on its own screen.
	 */
	const kit = useKit();
	let newCategory = $state<NewCategory>();
	let newUnit = $state<NewUnit>();
	let newSupplier = $state<NewSupplier>();
	const canAddCategory = $derived(kit.canOpen('/dashboard/admin-panel/categories'));
	const canAddUnit = $derived(kit.canOpen('/dashboard/admin-panel/units'));
	const canAddSupplier = $derived(Boolean(data.canManage && data.supplierForm));

	const flag = (name: string, label: string): LookupField => ({
		name,
		label,
		type: 'checkbox',
		required: false,
		inTable: false,
		trueLabel: m.common_yes(),
		falseLabel: m.common_no()
	});

	const fields = $derived<LookupField[]>([
		{ name: 'name', label: m.common_name(), type: 'text' },
		{ name: 'image', label: m.stock_f_image(), type: 'image', required: false },
		{ name: 'sku', label: m.stock_f_code_sku(), type: 'text' },
		// The Amharic name shows as a column when the interface is in Amharic.
		{
			name: 'nameAm',
			label: m.stock_f_name_am(),
			type: 'text',
			required: false,
			inTable: getLocale() === 'am'
		},
		...(kit.has('variants')
			? ([
					{ name: 'variantLabel', label: m.stock_f_variant(), type: 'text', required: false },
					{
						name: 'parentItemId',
						label: m.stock_f_variant_of(),
						type: 'reference',
						options: 'parentList',
						display: 'parent',
						required: false,
						inTable: false
					}
				] satisfies LookupField[])
			: []),
		{
			name: 'categoryId',
			label: m.stock_col_category(),
			type: 'reference',
			options: 'categoryList',
			display: 'category',
			required: false,
			create: canAddCategory ? async (typed) => newCategory?.open(typed) : undefined
		},
		{
			name: 'supplierId',
			label: m.stock_f_main_supplier(),
			type: 'reference',
			options: 'supplierList',
			display: 'supplier',
			// The server insists for stock-tracked items; services may leave it empty.
			required: false,
			create: canAddSupplier ? async (typed) => newSupplier?.open(typed) : undefined
		},
		{
			name: 'baseUomId',
			label: m.stock_f_counted_in(),
			type: 'reference',
			options: 'unitList',
			display: 'unit',
			create: canAddUnit ? async (typed) => newUnit?.open(typed) : undefined
		},
		{ name: 'salePrice', label: m.stock_f_sale_price(), type: 'money', required: false },
		{
			name: 'taxCode',
			label: m.stock_f_vat(),
			type: 'select',
			choices: TAX_CODE_CHOICES,
			inTable: false
		},
		{
			name: 'totRate',
			label: m.stock_f_tot(),
			type: 'number',
			required: false,
			inTable: false
		},
		{
			name: 'reorderLevel',
			label: m.stock_f_reorder(),
			type: 'number',
			required: false,
			inTable: false
		},
		{
			name: 'warrantyMonths',
			label: m.stock_f_warranty(),
			type: 'number',
			required: false,
			inTable: false
		},
		{
			name: 'weightKg',
			label: m.stock_f_weight(),
			type: 'number',
			required: false,
			inTable: false
		},
		{
			name: 'storageCondition',
			label: m.stock_f_storage(),
			type: 'select',
			choices: STORAGE_CHOICES,
			inTable: false
		},
		flag('stockTracked', m.stock_f_stock_tracked()),
		// The fields of features the business turned off are hidden; the server keeps them as they
		// were on an item that has them.
		...(kit.has('variants') ? [flag('isKit', m.stock_f_is_kit())] : []),
		...(kit.has('lots')
			? [flag('trackLots', m.stock_f_track_lots()), flag('trackExpiry', m.stock_f_track_expiry())]
			: []),
		...(kit.has('serials') ? [flag('trackSerials', m.stock_f_track_serials())] : []),
		flag('sellable', m.stock_f_sold()),
		flag('purchasable', m.stock_f_bought()),
		flag('leasable', m.stock_f_rented()),
		flag('consumable', m.stock_f_consumable()),
		flag('perishable', m.stock_f_perishable()),
		flag('prescriptionOnly', m.stock_f_prescription()),
		flag('controlledSubstance', m.stock_f_controlled()),
		{
			name: 'description',
			label: m.stock_f_description(),
			type: 'textarea',
			rows: 3,
			required: false,
			inTable: false
		},
		{ name: 'status', label: m.common_status(), type: 'boolean' }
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
	<div data-tour="items-list">
		<LookupSection
			config={{ entity: m.stock_item(), plural: m.common_items(), fields, extraColumns }}
			rows={data.rows}
			addForm={data.addForm}
			editForm={data.editForm}
			canDelete={data.isSuperAdmin}
			{options}
			actions={{ add: '?/add', edit: '?/edit', delete: '?/delete' }}
			schemas={{ add: itemAdd, edit: itemEdit }}
			readonly={!data.canManage}
		/>
	</div>
</div>
