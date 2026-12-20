<script lang="ts">
	import type { SuperValidated } from 'sveltekit-superforms';
	import UserStar from '@lucide/svelte/icons/user-star';
	import FormDialog from '@nahu/admin-kit/formComponents/FormDialog.svelte';
	import InputComp from '@nahu/admin-kit/formComponents/InputComp.svelte';
	import { salesPersonSave } from '$lib/schemas/commissions';
	import { suggestCode } from '$lib/commissions';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * A sales person: a member of staff picked by their login, or someone from outside typed in by
	 * name and phone — whichever the business allows. A new one can get a promo code and a rate of
	 * their own at once, so one dialog sets them up.
	 */
	let {
		form,
		staff,
		allowStaff,
		allowOutsiders,
		takenCodes = [],
		open = $bindable(false),
		seed = {}
	}: {
		form: SuperValidated<Record<string, unknown>>;
		/** Staff not yet sales people. */
		staff: { value: string; name: string }[];
		allowStaff: boolean;
		allowOutsiders: boolean;
		takenCodes?: string[];
		open?: boolean;
		seed?: Record<string, unknown>;
	} = $props();

	const values = $derived({
		id: 0,
		userId: '',
		name: '',
		phone: '',
		monthlyTarget: null,
		tin: '',
		note: '',
		isActive: true,
		code: '',
		codeDiscount: null,
		rate: null,
		...seed
	});
	const isNew = $derived(!values.id);
	const kinds = $derived([
		...(allowStaff ? [{ value: 'staff', name: m.commission_person_staff() }] : []),
		...(allowOutsiders ? [{ value: 'outside', name: m.commission_person_outside() }] : [])
	]);
	/** Staff or from outside: follows the person being edited, and the reader's pick after. */
	let kind = $derived<'staff' | 'outside'>(
		values.userId ? 'staff' : allowOutsiders ? 'outside' : 'staff'
	);
	const staffItems = $derived(
		values.userId && !staff.some((s) => s.value === values.userId)
			? [{ value: String(values.userId), name: String(values.name) }, ...staff]
			: staff
	);
</script>

<FormDialog
	bind:open
	hideTrigger
	seed={values}
	title={isNew ? m.commission_person_new() : m.commission_person_edit()}
	description={isNew ? m.commission_person_dialog_hint() : undefined}
	action="?/savePerson"
	data={form}
	schema={salesPersonSave}
	submitLabel={isNew ? m.commission_person_add() : m.common_save()}
	submitIcon={UserStar}
	resetOnSuccess={isNew}
>
	{#snippet fields({ form, errors, values: v })}
		<InputComp {form} {errors} name="id" type="hidden" />
		{#if kinds.length > 1}
			<fieldset class="flex flex-col gap-2">
				<legend class="text-sm font-medium">{m.commission_person_kind()}</legend>
				<div class="grid grid-cols-2 gap-2">
					{#each kinds as k (k.value)}
						<button
							type="button"
							class="rounded-md border px-3 py-3 text-sm font-medium transition-colors {kind ===
							k.value
								? 'border-primary bg-primary/10 text-primary'
								: 'hover:bg-muted'}"
							aria-pressed={kind === k.value}
							onclick={() => {
								kind = k.value as 'staff' | 'outside';
								if (kind === 'outside') form.update((f) => ({ ...f, userId: '' }));
							}}>{k.name}</button
						>
					{/each}
				</div>
			</fieldset>
		{/if}
		{#if kind === 'staff' && allowStaff}
			<InputComp
				{form}
				{errors}
				name="userId"
				type="combo"
				label={m.commission_person_login()}
				items={staffItems}
				description={staffItems.length
					? m.commission_person_login_hint()
					: m.commission_person_no_staff()}
				required
			/>
			<InputComp
				{form}
				{errors}
				name="name"
				label={m.commission_person_shown_as()}
				placeholder={staffItems.find((s) => s.value === v.userId)?.name}
			/>
		{:else}
			<InputComp {form} {errors} name="userId" type="hidden" />
			<InputComp {form} {errors} name="name" label={m.common_name()} required autocomplete="off" />
		{/if}
		<InputComp {form} {errors} name="phone" type="tel" label={m.common_phone()} inputmode="tel" />
		<InputComp
			{form}
			{errors}
			name="monthlyTarget"
			type="number"
			min="0"
			step="any"
			inputmode="decimal"
			label={m.commission_person_target()}
			description={m.commission_person_target_hint()}
		/>
		{#if isNew}
			<div class="grid gap-4 rounded-md border bg-muted/30 p-3">
				<p class="text-sm font-medium">{m.commission_person_quick_setup()}</p>
				<div class="flex items-end gap-2">
					<div class="min-w-0 flex-1">
						<InputComp
							{form}
							{errors}
							name="code"
							label={m.commission_person_their_code()}
							placeholder={m.commission_sale_code_placeholder()}
						/>
					</div>
					<button
						type="button"
						class="mb-0.5 h-9 rounded-md border px-3 text-sm hover:bg-muted"
						onclick={() =>
							form.update((f) => ({
								...f,
								code: suggestCode(
									String(v.name || staffItems.find((s) => s.value === v.userId)?.name || ''),
									takenCodes
								)
							}))}>{m.commission_person_suggest_code()}</button
					>
				</div>
				{#if v.code}
					<InputComp
						{form}
						{errors}
						name="codeDiscount"
						type="number"
						min="0"
						max="100"
						step="any"
						inputmode="decimal"
						label={m.commission_code_discount()}
					/>
				{/if}
				<InputComp
					{form}
					{errors}
					name="rate"
					type="number"
					min="0"
					max="100"
					step="any"
					inputmode="decimal"
					label={m.commission_person_rate()}
					description={m.commission_person_rate_hint()}
				/>
			</div>
		{/if}
		{#if kind === 'outside'}
			<InputComp {form} {errors} name="tin" label={m.commission_person_tin()} inputmode="numeric" />
		{/if}
		<InputComp {form} {errors} name="note" label={m.common_note()} />
		{#if !isNew}
			<InputComp
				{form}
				{errors}
				name="isActive"
				type="checkboxSingle"
				label={m.commission_person_active()}
			/>
		{/if}
	{/snippet}
</FormDialog>
