<script lang="ts" module>
	export type RuleSeed = {
		id?: number;
		salesPersonId?: number | null;
		itemId?: number | null;
		categoryId?: number | null;
		basis?: string;
		rate?: number;
		validFrom?: string | null;
		validTo?: string | null;
		note?: string | null;
		isActive?: boolean;
	};
</script>

<script lang="ts">
	import type { SuperValidated } from 'sveltekit-superforms';
	import Percent from '@lucide/svelte/icons/percent';
	import FormDialog from '@nahu/admin-kit/formComponents/FormDialog.svelte';
	import InputComp from '@nahu/admin-kit/formComponents/InputComp.svelte';
	import { ruleSave } from '$lib/schemas/commissions';
	import { BASIS_CHOICES } from '$lib/commissionText';
	import { m } from '$lib/paraglide/messages.js';

	type Option = { value: number; name: string; description?: string | null; image?: string | null };
	/** Options as the pickers take them: no description is `undefined`, not `null`. */
	const asItems = (list: Option[]) =>
		list.map((o) => ({ ...o, description: o.description ?? undefined }));

	/**
	 * A commission rate: for everyone or one person, on everything, a category or one product, as a
	 * percent of the sale or the profit, a fixed amount per unit, or none. Opened from the rates
	 * page, a person's page (`lockPerson`) or an item's page (`lockItem`), which fix that part.
	 */
	let {
		form,
		people,
		items = [],
		categories = [],
		open = $bindable(false),
		seed = {},
		lockPerson = false,
		lockItem = false,
		unit = null
	}: {
		form: SuperValidated<Record<string, unknown>>;
		people: Option[];
		items?: Option[];
		categories?: Option[];
		open?: boolean;
		seed?: RuleSeed;
		/** Opened for one person: not asked whom it is for. */
		lockPerson?: boolean;
		/** Opened for one item: not asked what it is for. */
		lockItem?: boolean;
		/** The item's unit, for "per pcs". */
		unit?: string | null;
	} = $props();

	const values = $derived({
		id: seed.id ?? 0,
		salesPersonId: seed.salesPersonId ?? 0,
		scope: seed.itemId ? 'item' : seed.categoryId ? 'category' : 'all',
		itemId: seed.itemId ?? 0,
		categoryId: seed.categoryId ?? 0,
		basis: seed.basis ?? 'sale',
		rate: seed.rate ?? 0,
		validFrom: seed.validFrom ?? '',
		validTo: seed.validTo ?? '',
		note: seed.note ?? '',
		isActive: seed.isActive ?? true
	});

	const scopes = $derived([
		{ value: 'all', name: m.commission_scope_all() },
		...(categories.length ? [{ value: 'category', name: m.commission_scope_category() }] : []),
		{ value: 'item', name: m.commission_scope_item() }
	]);
	const bases = BASIS_CHOICES().map((b) => ({
		...b,
		description:
			b.value === 'sale'
				? m.commission_basis_sale_hint()
				: b.value === 'profit'
					? m.commission_basis_profit_hint()
					: b.value === 'fixed'
						? m.commission_basis_fixed_hint()
						: m.commission_basis_none_hint()
	}));
</script>

<FormDialog
	bind:open
	hideTrigger
	seed={values}
	title={values.id ? m.commission_rule_edit() : m.commission_rule_new()}
	description={m.commission_rule_dialog_hint()}
	action="?/saveCommissionRule"
	data={form}
	schema={ruleSave}
	submitLabel={m.common_save()}
	submitIcon={Percent}
>
	{#snippet fields({ form, errors, values: v })}
		<InputComp {form} {errors} name="id" type="hidden" />
		{#if lockPerson}
			<InputComp {form} {errors} name="salesPersonId" type="hidden" />
		{:else}
			<InputComp
				{form}
				{errors}
				name="salesPersonId"
				type="combo"
				label={m.commission_rule_who()}
				items={[{ value: 0, name: m.commission_rule_everyone() }, ...asItems(people)]}
				description={m.commission_rule_who_hint()}
			/>
		{/if}
		{#if lockItem}
			<InputComp {form} {errors} name="scope" type="hidden" />
			<InputComp {form} {errors} name="itemId" type="hidden" />
		{:else}
			<InputComp
				{form}
				{errors}
				name="scope"
				type="radio"
				label={m.commission_rule_what()}
				items={scopes}
			/>
			{#if v.scope === 'item'}
				<InputComp
					{form}
					{errors}
					name="itemId"
					type="imagePicker"
					label={m.commission_scope_item()}
					items={asItems(items)}
					required
				/>
			{:else if v.scope === 'category'}
				<InputComp
					{form}
					{errors}
					name="categoryId"
					type="combo"
					label={m.commission_scope_category()}
					items={asItems(categories)}
					required
				/>
			{/if}
		{/if}
		<InputComp
			{form}
			{errors}
			name="basis"
			type="radio"
			label={m.commission_rule_how()}
			items={bases}
		/>
		{#if v.basis !== 'none'}
			<InputComp
				{form}
				{errors}
				name="rate"
				type="number"
				step="any"
				min="0"
				inputmode="decimal"
				label={v.basis === 'fixed'
					? unit
						? m.commission_rule_amount_unit({ unit })
						: m.commission_rule_amount()
					: m.commission_rule_percent()}
				description={bases.find((b) => b.value === v.basis)?.description}
				required
			/>
		{/if}
		<div class="grid gap-4 sm:grid-cols-2">
			<InputComp
				{form}
				{errors}
				name="validFrom"
				type="date"
				label={m.commission_rule_from()}
				allowEmpty
				futureDays
				oldDays
			/>
			<InputComp
				{form}
				{errors}
				name="validTo"
				type="date"
				label={m.commission_rule_to()}
				allowEmpty
				futureDays
				oldDays
			/>
		</div>
		<p class="-mt-2 text-xs text-muted-foreground">{m.commission_rule_dates_hint()}</p>
		<InputComp {form} {errors} name="note" label={m.common_note()} />
		<InputComp
			{form}
			{errors}
			name="isActive"
			type="checkboxSingle"
			label={m.commission_in_use()}
		/>
	{/snippet}
</FormDialog>
