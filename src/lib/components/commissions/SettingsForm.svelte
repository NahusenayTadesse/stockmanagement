<script lang="ts">
	import type { SuperValidated } from 'sveltekit-superforms';
	import type { z } from 'zod/v4';
	import Save from '@lucide/svelte/icons/save';
	import * as Card from '@nahu/admin-kit/components/ui/card/index.js';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import InputComp from '@nahu/admin-kit/formComponents/InputComp.svelte';
	import LoadingBtn from '@nahu/admin-kit/formComponents/LoadingBtn.svelte';
	import Errors from '@nahu/admin-kit/formComponents/Errors.svelte';
	import { createForm } from '@nahu/admin-kit/forms/createForm';
	import { settingsSave } from '$lib/schemas/commissions';
	import SettingSwitch from './SettingSwitch.svelte';
	import { m } from '$lib/paraglide/messages.js';

	/** How sales people and commission work for the business: each its own choice. */
	let {
		data,
		canManage,
		credit,
		sms
	}: {
		data: SuperValidated<z.infer<typeof settingsSave>>;
		canManage: boolean;
		/** Sales on credit are on: when commission on them is paid is a choice. */
		credit: boolean;
		/** Texts are on: an outsider can be told when their code is used. */
		sms: boolean;
	} = $props();

	// svelte-ignore state_referenced_locally
	const settings = createForm(data, settingsSave, { resetForm: false });
	const form = settings.form;
	const errors = settings.errors;
	const allErrors = settings.allErrors;
	const delayed = settings.delayed;
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{m.commission_settings_title()}</Card.Title>
		<Card.Description>{m.commission_settings_intro()}</Card.Description>
	</Card.Header>
	<Card.Content>
		<form
			method="POST"
			action="?/saveSettings"
			use:settings.enhance
			class="flex flex-col gap-6"
			id="commission-settings"
		>
			<Errors allErrors={$allErrors} />
			<fieldset class="grid gap-2 sm:grid-cols-2" disabled={!canManage}>
				<legend class="mb-2 text-sm font-semibold">{m.commission_settings_who()}</legend>
				<SettingSwitch
					name="staff"
					label={m.commission_set_staff()}
					bind:checked={$form.staff}
					disabled={!canManage}
				/>
				<SettingSwitch
					name="outsiders"
					label={m.commission_set_outsiders()}
					bind:checked={$form.outsiders}
					disabled={!canManage}
				/>
			</fieldset>
			<fieldset class="grid gap-2" disabled={!canManage}>
				<legend class="mb-2 text-sm font-semibold">{m.commission_settings_sale()}</legend>
				<SettingSwitch
					name="creditRecorder"
					label={m.commission_set_credit_recorder()}
					hint={m.commission_set_credit_recorder_hint()}
					bind:checked={$form.creditRecorder}
					disabled={!canManage}
				/>
				<SettingSwitch
					name="showAtSale"
					label={m.commission_set_show_at_sale()}
					bind:checked={$form.showAtSale}
					disabled={!canManage}
				/>
				<SettingSwitch
					name="promoCodes"
					label={m.commission_set_promo_codes()}
					bind:checked={$form.promoCodes}
					disabled={!canManage}
				/>
				<SettingSwitch
					name="split"
					label={m.commission_set_split()}
					hint={m.commission_set_split_hint()}
					bind:checked={$form.split}
					disabled={!canManage}
				/>
				<SettingSwitch
					name="onReceipt"
					label={m.commission_set_on_receipt()}
					bind:checked={$form.onReceipt}
					disabled={!canManage}
				/>
			</fieldset>
			<fieldset class="grid gap-2" disabled={!canManage}>
				<legend class="mb-2 text-sm font-semibold">{m.commission_settings_paying()}</legend>
				{#if credit}
					<InputComp
						{form}
						{errors}
						name="earnWhen"
						type="radio"
						label={m.commission_set_earn_when()}
						items={[
							{ value: 'sold', name: m.commission_set_earn_sold() },
							{ value: 'paid', name: m.commission_set_earn_paid() }
						]}
					/>
				{/if}
				<SettingSwitch
					name="ownPage"
					label={m.commission_set_own_page()}
					hint={m.commission_set_own_page_hint()}
					bind:checked={$form.ownPage}
					disabled={!canManage}
				/>
				{#if sms}
					<SettingSwitch
						name="textOnUse"
						label={m.commission_set_text_on_use()}
						bind:checked={$form.textOnUse}
						disabled={!canManage}
					/>
				{/if}
				<div class="grid gap-3 sm:grid-cols-2">
					<InputComp
						{form}
						{errors}
						name="withholdPercent"
						type="number"
						min="0"
						max="100"
						step="any"
						inputmode="decimal"
						label={m.commission_set_withhold()}
						description={m.commission_set_withhold_hint()}
					/>
					{#if $form.withholdPercent}
						<InputComp
							{form}
							{errors}
							name="withholdOver"
							type="number"
							min="0"
							step="any"
							inputmode="decimal"
							label={m.commission_set_withhold_over()}
						/>
					{/if}
				</div>
			</fieldset>
			{#if canManage}
				<Button type="submit" class="self-start">
					{#if $delayed}<LoadingBtn name={m.common_saving()} />{:else}<Save
							class="size-4"
						/>{m.common_save()}{/if}
				</Button>
			{/if}
		</form>
	</Card.Content>
</Card.Root>
