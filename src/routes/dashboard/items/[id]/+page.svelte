<script lang="ts">
	import { useKit } from '@nahu/admin-kit/context';
	import { m } from '$lib/paraglide/messages.js';
	import { resolve } from '$app/paths';
	import { getLocale } from '$lib/paraglide/runtime';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import LookupSection from '@nahu/admin-kit/components/lookup/LookupSection.svelte';
	import SingleTable from '@nahu/admin-kit/components/SingleTable.svelte';
	import * as Card from '@nahu/admin-kit/components/ui/card/index.js';
	import { Badge } from '@nahu/admin-kit/components/ui/badge/index.js';
	import { formatETB } from '@nahu/admin-kit/global';
	import { barcodeAdd, barcodeEdit, STORAGE_CHOICES, unitAdd, unitEdit } from '$lib/schemas/items';
	import { TAX_CODE_LABELS, qty } from '$lib/format';
	import { cardColumns, heldColumns, stockColumns } from './columns';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import PageSection from '@nahu/admin-kit/components/PageSection.svelte';
	import ImageViewer from '@nahu/admin-kit/components/ImageViewer.svelte';
	import { fileUrl } from '@nahu/admin-kit/files';
	import KitComponents from './KitComponents.svelte';
	import Variants from './Variants.svelte';
	import ReorderRules from './ReorderRules.svelte';
	import { itemFieldOn } from '$lib/itemFields';

	let { data } = $props();
	const kit = useKit();

	const it = $derived(data.item);
	/** In the Amharic interface, the item's Amharic name leads when it has one. */
	const title = $derived(getLocale() === 'am' && it.nameAm ? it.nameAm : it.name);
	const total = $derived(data.stock.reduce((sum, r) => sum + Number(r.quantity), 0));
	let viewing = $state(false);
	/** Whether a field's feature is on: the details of features turned off are left out. */
	const shown = (field: string) => itemFieldOn(field, (feature) => kit.has(feature));

	const flags = $derived(
		(
			[
				it.isKit ? m.stock_t_kit() : !it.stockTracked && m.stock_flag_service(),
				it.parentItemId && m.stock_flag_variant({ label: it.variantLabel ?? '' }),
				it.trackLots && m.stock_flag_lots(),
				it.trackExpiry && m.stock_flag_expiry(),
				it.trackSerials && m.stock_flag_serials(),
				shown('sellable') && it.sellable && m.stock_f_sold(),
				shown('purchasable') && it.purchasable && m.stock_f_bought(),
				shown('leasable') && it.leasable && m.stock_f_rented(),
				shown('consumable') && it.consumable && m.stock_f_consumable(),
				shown('perishable') && it.perishable && m.stock_f_perishable(),
				shown('prescriptionOnly') && it.prescriptionOnly && m.stock_f_prescription(),
				shown('controlledSubstance') && it.controlledSubstance && m.stock_flag_controlled()
			] as (string | false | null | 0)[]
		).filter((f): f is string => Boolean(f))
	);

	const details = $derived(
		(
			[
				{ name: m.stock_col_code(), value: it.sku },
				...(data.parent
					? [
							{
								name: m.stock_variant_of(),
								value: `${data.parent.name} — ${data.parent.sku}`,
								href: resolve('/dashboard/items/[id]', { id: String(data.parent.id) })
							}
						]
					: []),
				{ field: 'nameAm', name: m.stock_amharic_name(), value: it.nameAm || '—' },
				{ name: m.stock_col_category(), value: data.category ?? '—' },
				{
					name: m.stock_f_main_supplier(),
					value: data.supplier
						? `${data.supplier.name}${data.supplier.phone ? ` · ${data.supplier.phone}` : ''}`
						: '—',
					href: data.supplier
						? resolve('/dashboard/suppliers/[id]', { id: String(data.supplier.id) })
						: null
				},
				{
					name: m.stock_f_counted_in(),
					value: data.base ? `${data.base.name} (${data.base.symbol})` : '—'
				},
				{
					field: 'storageCondition',
					name: m.stock_f_storage(),
					value:
						STORAGE_CHOICES.find((c) => c.value === it.storageCondition)?.name ??
						it.storageCondition
				},
				{ name: m.stock_on_hand(), value: qty(total, data.base?.symbol) },
				{ name: m.stock_average_cost(), value: formatETB(it.avgCost) },
				{ name: m.stock_stock_value(), value: formatETB(total * it.avgCost) },
				{ name: m.stock_sale_price(), value: it.salePrice == null ? '—' : formatETB(it.salePrice) },
				{
					field: 'taxCode',
					name: m.stock_f_vat(),
					value: TAX_CODE_LABELS[it.taxCode] ?? it.taxCode
				},
				{
					field: 'warrantyMonths',
					name: m.stock_warranty(),
					value: it.warrantyMonths ? m.stock_warranty_months({ months: it.warrantyMonths }) : '—'
				},
				{
					field: 'weightKg',
					name: m.stock_weight(),
					value:
						it.weightKg == null
							? '—'
							: m.stock_weight_per({
									kg: it.weightKg,
									unit: data.base?.symbol ?? m.stock_unit_word()
								})
				},
				{
					field: 'reorderLevel',
					name: m.stock_reorder_at(),
					value: it.reorderLevel == null ? '—' : qty(it.reorderLevel, data.base?.symbol)
				}
			] as { field?: string; name: string; value: string; href?: string | null }[]
		).filter((d) => !d.field || shown(d.field))
	);

	const unitOptions = $derived({ uomId: data.unitList });
	const barcodeUnitOptions = $derived({
		uomId: [{ value: 0, name: m.stock_base_unit() }, ...data.unitList]
	});
	import History from '$lib/components/History.svelte';
	import ItemCommission from '$lib/components/commissions/ItemCommission.svelte';
</script>

<div class="flex flex-col gap-8">
	<PageHeader {title} description={title !== it.name ? it.name : undefined}>
		{#snippet badges()}
			{#each flags as f (f)}<Badge variant="secondary">{f}</Badge>{/each}
			{#if !it.isActive}<Badge variant="destructive">{m.stock_inactive()}</Badge>{/if}
		{/snippet}
	</PageHeader>

	<div class="grid gap-6 lg:grid-cols-2">
		<Card.Root>
			<Card.Content class="flex flex-col gap-4">
				{#if it.image}
					<!-- Neutral tile, so a product shot on white and one on black both read. -->
					<button
						type="button"
						onclick={() => (viewing = true)}
						class="flex h-56 items-center justify-center overflow-hidden rounded-lg border bg-muted p-2 hover:ring-2 hover:ring-ring/50"
					>
						<img
							src={fileUrl(it.image)}
							alt={m.stock_item_photo_alt({ name: it.name })}
							class="max-h-full w-auto object-contain"
						/>
					</button>
					<ImageViewer images={[fileUrl(it.image)]} bind:open={viewing} title={it.name} />
				{/if}
				<SingleTable singleTable={details} />
			</Card.Content>
		</Card.Root>

		<div class="flex flex-col gap-6">
			<!-- Packs already on an item stay in view, so they can still be changed or removed. -->
			{#if kit.has('packs') || data.units.rows.length}
				<Card.Root>
					<Card.Header>
						<Card.Title>{m.stock_pack_units()}</Card.Title>
						<Card.Description>
							{m.stock_pack_units_hint({ base: data.base?.symbol ?? m.stock_base_units() })}
						</Card.Description>
					</Card.Header>
					<Card.Content>
						<LookupSection
							config={{
								entity: m.stock_unit(),
								plural: m.stock_units(),
								fields: [
									{
										name: 'uomId',
										label: m.stock_unit(),
										type: 'reference',
										options: 'unitList',
										display: 'unit',
										picker: 'select'
									},
									{
										name: 'factor',
										label: m.stock_in_one({ unit: data.base?.symbol ?? m.stock_base_units() }),
										type: 'number'
									}
								]
							}}
							rows={data.units.rows}
							addForm={data.units.addForm}
							editForm={data.units.editForm}
							canDelete={data.canManage}
							options={unitOptions}
							actions={{ add: '?/addUnit', edit: '?/editUnit', delete: '?/deleteUnit' }}
							schemas={{ add: unitAdd, edit: unitEdit }}
							readonly={!data.canManage}
						/>
					</Card.Content>
				</Card.Root>
			{/if}

			{#if kit.has('barcodes')}
				<Card.Root>
					<Card.Header>
						<Card.Title>{m.stock_barcodes()}</Card.Title>
					</Card.Header>
					<Card.Content>
						<LookupSection
							config={{
								entity: m.stock_barcode(),
								plural: m.stock_barcodes(),
								fields: [
									{ name: 'code', label: m.stock_col_code(), type: 'text' },
									{
										name: 'uomId',
										label: m.stock_identifies(),
										type: 'reference',
										options: 'unitList',
										display: 'unit',
										picker: 'select',
										required: false
									}
								]
							}}
							rows={data.barcodes.rows}
							addForm={data.barcodes.addForm}
							editForm={data.barcodes.editForm}
							canDelete={data.canManage}
							options={barcodeUnitOptions}
							actions={{ add: '?/addBarcode', edit: '?/editBarcode', delete: '?/deleteBarcode' }}
							schemas={{ add: barcodeAdd, edit: barcodeEdit }}
							readonly={!data.canManage}
							table={{ search: true }}
						/>
					</Card.Content>
				</Card.Root>
			{/if}
		</div>
	</div>

	{#if data.kit}
		<PageSection
			title={m.stock_components()}
			hint={m.stock_components_hint({ unit: data.base?.symbol ?? m.stock_unit_word() })}
		>
			<KitComponents
				kit={data.kit}
				unitList={data.unitList}
				salePrice={it.salePrice}
				unit={data.base?.symbol}
				readonly={!data.canManage}
			/>
		</PageSection>
	{/if}

	{#if data.commission}
		<PageSection title={m.commission_item_title()} hint={m.commission_item_hint()}>
			<ItemCommission item={it} unit={data.base?.symbol ?? null} commission={data.commission} />
		</PageSection>
	{/if}

	{#if !data.parent && (kit.has('variants') || data.variants.length)}
		<PageSection title={m.stock_variants()}>
			<Variants variants={data.variants} form={data.variantForm} unit={data.base?.symbol} />
		</PageSection>
	{/if}

	{#if it.stockTracked && kit.has('reorder')}
		<PageSection title={m.stock_reorder_by_location()}>
			<ReorderRules
				rules={data.rules}
				locations={data.ruleLocations}
				unit={data.base?.symbol}
				readonly={!data.canManage}
			/>
		</PageSection>
	{/if}

	{#if data.held.length}
		<PageSection title={m.stock_held()} hint={m.stock_held_hint()}>
			<DataTable
				variant="compact"
				search
				data={data.held}
				columns={heldColumns(data.base?.symbol ?? '')}
			/>
		</PageSection>
	{/if}

	<PageSection title={m.stock_where_it_is()}>
		{#if data.stock.length}
			<DataTable
				data={data.stock}
				columns={stockColumns}
				fileName={m.stock_stock_file({ item: it.name })}
				variant="compact"
				search
			/>
		{:else}
			<p class="text-muted-foreground">{m.stock_none_in_stock()}</p>
		{/if}
	</PageSection>

	<PageSection title={m.stock_bin_card()} hint={m.stock_bin_card_hint()}>
		{#if data.card.length}
			<DataTable
				data={data.card}
				columns={cardColumns}
				fileName={m.stock_bin_card_file({ item: it.name })}
				variant="compact"
				search
			/>
		{:else}
			<p class="text-muted-foreground">{m.stock_no_movements()}</p>
		{/if}
	</PageSection>
	<History entries={data.history} />
</div>
