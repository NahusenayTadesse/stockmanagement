<script lang="ts">
	import { enhance } from '$app/forms';
	import { resolve } from '$app/paths';
	import UserStar from '@lucide/svelte/icons/user-star';
	import Pencil from '@lucide/svelte/icons/pencil';
	import * as Card from '@nahu/admin-kit/components/ui/card/index.js';
	import * as Dialog from '@nahu/admin-kit/components/ui/dialog/index.js';
	import { Badge } from '@nahu/admin-kit/components/ui/badge/index.js';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import LoadingBtn from '@nahu/admin-kit/formComponents/LoadingBtn.svelte';
	import { formatETB } from '@nahu/admin-kit/global';
	import SellerField, {
		sellerProblem,
		type SellerChoice
	} from '$lib/components/sales/SellerField.svelte';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * Who sold this sale — the sales person or the shares, the promo code — and what each earned.
	 * Someone who may manage commission can change who gets the credit; what it earned is worked
	 * out again, unless it was already paid.
	 */
	let {
		seller
	}: {
		seller: {
			salesPersonId: number | null;
			person: string | null;
			code: string | null;
			discountPercent: number | null;
			shares: { salesPersonId: number; name: string; share: number }[];
			earned: { salesPersonId: number; name: string; amount: number; paid: boolean }[];
			people: { value: number; name: string; description?: string; userId: string | null }[];
			split: boolean;
			canChange: boolean;
		};
	} = $props();

	let open = $state(false);
	let busy = $state(false);
	let choice = $state<SellerChoice>({
		salesPersonId: null,
		promoCode: '',
		shares: [],
		discountPercent: null
	});
	const paid = $derived(seller.earned.some((e) => e.paid));
	const problem = $derived(sellerProblem(choice));

	function start() {
		choice = {
			salesPersonId: seller.salesPersonId,
			promoCode: '',
			shares: seller.shares.map((s) => ({ salesPersonId: s.salesPersonId, share: s.share })),
			discountPercent: null
		};
		open = true;
	}
</script>

<Card.Root>
	<Card.Header class="flex flex-row flex-wrap items-center justify-between gap-2">
		<div class="flex flex-col gap-1">
			<Card.Description class="flex items-center gap-2"
				><UserStar class="size-4" />{m.commission_sold_by()}</Card.Description
			>
			<Card.Title class="text-lg">
				{#if seller.shares.length > 1}
					{seller.shares.map((s) => `${s.name} (${s.share}%)`).join(', ')}
				{:else if seller.salesPersonId}
					<a
						class="hover:underline"
						href={resolve('/dashboard/commissions/people/[id]', {
							id: String(seller.salesPersonId)
						})}>{seller.person}</a
					>
				{:else}
					<span class="text-muted-foreground">{m.commission_sale_nobody()}</span>
				{/if}
			</Card.Title>
		</div>
		{#if seller.canChange && !paid}
			<Button variant="outline" size="sm" onclick={start}
				><Pencil class="size-4" />{m.commission_change_seller()}</Button
			>
		{/if}
	</Card.Header>
	{#if seller.code || seller.earned.length || paid}
		<Card.Content class="flex flex-wrap items-center gap-2 text-sm">
			{#if seller.code}
				<Badge variant="secondary" class="font-mono">{seller.code}</Badge>
				{#if seller.discountPercent}<span class="text-muted-foreground"
						>{m.commission_sale_code_off({ percent: seller.discountPercent })}</span
					>{/if}
			{/if}
			{#each seller.earned as e (e.salesPersonId)}
				<span>
					{m.commission_earned_line({ name: e.name, amount: formatETB(e.amount) })}{e.paid
						? ` · ${m.commission_paid_status()}`
						: ''}
				</span>
			{/each}
			{#if paid && seller.canChange}
				<span class="text-xs text-muted-foreground">{m.commission_change_after_paid()}</span>
			{/if}
		</Card.Content>
	{/if}
</Card.Root>

<Dialog.Root bind:open>
	<Dialog.Content class="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
		<Dialog.Header>
			<Dialog.Title>{m.commission_change_seller()}</Dialog.Title>
			<Dialog.Description>{m.commission_change_seller_hint()}</Dialog.Description>
		</Dialog.Header>
		<form
			method="POST"
			action="?/recredit"
			class="flex flex-col gap-4"
			use:enhance={() => {
				busy = true;
				return async ({ result, update }) => {
					await update();
					busy = false;
					if (result.type === 'success') open = false;
				};
			}}
		>
			<input type="hidden" name="salesPersonId" value={choice.salesPersonId ?? 0} />
			<input
				type="hidden"
				name="shares"
				value={choice.shares.length > 1 ? JSON.stringify(choice.shares) : ''}
			/>
			<SellerField
				seller={{
					people: seller.people,
					codes: [],
					me: null,
					showAtSale: true,
					split: seller.split,
					promoCodes: false,
					creditsRecorder: false
				}}
				bind:value={choice}
				idPrefix="recredit"
				compact
			/>
			{#if problem}<p class="text-sm text-destructive" role="alert">{problem}</p>{/if}
			<Button type="submit" disabled={busy || Boolean(problem)}>
				{#if busy}<LoadingBtn name={m.common_saving()} />{:else}{m.common_save()}{/if}
			</Button>
		</form>
	</Dialog.Content>
</Dialog.Root>
