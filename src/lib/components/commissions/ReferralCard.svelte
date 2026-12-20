<script lang="ts">
	import { resolve } from '$app/paths';
	import type { SuperValidated } from 'sveltekit-superforms';
	import type { z } from 'zod/v4';
	import Gift from '@lucide/svelte/icons/gift';
	import * as Card from '@nahu/admin-kit/components/ui/card/index.js';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import FormDialog from '@nahu/admin-kit/formComponents/FormDialog.svelte';
	import InputComp from '@nahu/admin-kit/formComponents/InputComp.svelte';
	import { formatETB } from '@nahu/admin-kit/global';
	import { referrerMake } from '$lib/schemas/commissions';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * A customer who brings friends: their referral code, and what it earned them — or, for one
	 * who has none yet, the button that gives them one.
	 */
	let {
		referral
	}: {
		referral: {
			referrer: {
				id: number;
				codes: { code: string; discountPercent: number | null }[];
				earned: number;
				owed: number;
				sales: number;
			} | null;
			form: SuperValidated<z.infer<typeof referrerMake>>;
			canMake: boolean;
		};
	} = $props();

	let open = $state(false);
	const r = $derived(referral.referrer);
</script>

<Card.Root>
	<Card.Header class="flex flex-row flex-wrap items-center justify-between gap-2">
		<div class="flex flex-col gap-1">
			<Card.Title class="flex items-center gap-2"
				><Gift class="size-5" />{m.commission_referral_title()}</Card.Title
			>
			<Card.Description>
				{r ? m.commission_referral_is() : m.commission_referral_hint()}
			</Card.Description>
		</div>
		{#if r}
			<Button
				variant="outline"
				size="sm"
				href={resolve('/dashboard/commissions/people/[id]', { id: String(r.id) })}
				>{m.commission_referral_open()}</Button
			>
		{:else if referral.canMake}
			<Button size="sm" onclick={() => (open = true)}
				><Gift class="size-4" />{m.commission_referral_make()}</Button
			>
		{/if}
	</Card.Header>
	{#if r}
		<Card.Content class="flex flex-wrap items-center gap-3 text-sm">
			{#each r.codes as c (c.code)}
				<span class="rounded-md border px-3 py-1 font-mono text-base font-semibold">{c.code}</span>
			{/each}
			<span class="text-muted-foreground">
				{m.commission_referral_numbers({
					sales: r.sales,
					earned: formatETB(r.earned),
					owed: formatETB(r.owed)
				})}
			</span>
		</Card.Content>
	{/if}
</Card.Root>

{#if referral.canMake && !r}
	<FormDialog
		bind:open
		hideTrigger
		title={m.commission_referral_make()}
		description={m.commission_referral_dialog_hint()}
		action="?/makeReferrer"
		data={referral.form}
		schema={referrerMake}
		submitLabel={m.commission_referral_make()}
		submitIcon={Gift}
	>
		{#snippet fields({ form, errors })}
			<InputComp {form} {errors} name="code" label={m.commission_person_their_code()} required />
			<InputComp
				{form}
				{errors}
				name="discountPercent"
				type="number"
				min="0"
				max="100"
				step="any"
				inputmode="decimal"
				label={m.commission_referral_friend_discount()}
			/>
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
				description={m.commission_referral_rate_hint()}
			/>
		{/snippet}
	</FormDialog>
{/if}
