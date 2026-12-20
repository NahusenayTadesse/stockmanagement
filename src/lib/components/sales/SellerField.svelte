<script lang="ts" module>
	import type { Share } from '$lib/commissions';
	import { m } from '$lib/paraglide/messages.js';

	/** What a sale screen sends about who sold: all optional. */
	export type SellerChoice = {
		salesPersonId: number | null;
		promoCode: string;
		shares: Share[];
		/** The promo code's discount, in percent, once the code is recognised. */
		discountPercent: number | null;
	};

	export const noSeller = (): SellerChoice => ({
		salesPersonId: null,
		promoCode: '',
		shares: [],
		discountPercent: null
	});

	/** What the sale screen sends: the person, the code, and the shares when there are several. */
	export function sellerPayload(value: SellerChoice | null | undefined) {
		if (!value) return { salesPersonId: null, promoCode: null, shares: [] };
		return {
			salesPersonId: value.salesPersonId,
			promoCode: value.promoCode.trim() || null,
			shares:
				value.shares.length > 1 ? value.shares.map((s) => ({ ...s, share: Number(s.share) })) : []
		};
	}

	/** Why the sale cannot go yet: shares not adding up to 100. */
	export function sellerProblem(value: SellerChoice | null | undefined) {
		if (!value || value.shares.length < 2) return null;
		const total = value.shares.reduce((s, x) => s + (Number(x.share) || 0), 0);
		return Math.abs(total - 100) > 0.01 ? m.commission_err_shares() : null;
	}
</script>

<script lang="ts">
	import Plus from '@lucide/svelte/icons/plus';
	import X from '@lucide/svelte/icons/x';
	import Check from '@lucide/svelte/icons/check';
	import UserStar from '@lucide/svelte/icons/user-star';
	import TicketPercent from '@lucide/svelte/icons/ticket-percent';
	import Users from '@lucide/svelte/icons/users';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { Input } from '@nahu/admin-kit/components/ui/input/index.js';
	import { Label } from '@nahu/admin-kit/components/ui/label/index.js';
	import ComboboxComp from '@nahu/admin-kit/formComponents/ComboboxComp.svelte';
	import { equalShares, normalCode } from '$lib/commissions';

	/**
	 * Who sold it, and the promo code the customer gave — both optional, on Record a sale and at the
	 * till. A code fills in its sales person and takes its discount off the prices; picking a person
	 * by hand wins over the code's. A business that shares sales can split one between people.
	 */
	let {
		seller,
		value = $bindable(),
		idPrefix = 'sale',
		compact = false
	}: {
		seller: {
			people: { value: number; name: string; description?: string; userId: string | null }[];
			codes: {
				id: number;
				code: string;
				salesPersonId: number | null;
				person: string | null;
				discountPercent: number | null;
			}[];
			me: number | null;
			showAtSale: boolean;
			split: boolean;
			promoCodes: boolean;
			creditsRecorder: boolean;
		};
		value: SellerChoice;
		idPrefix?: string;
		/** The till: one column, smaller. */
		compact?: boolean;
	} = $props();

	// svelte-ignore state_referenced_locally
	let open = $state(seller.showAtSale);
	let sharing = $derived(value.shares.length > 1);

	const typed = $derived(normalCode(value.promoCode));
	const code = $derived(typed ? seller.codes.find((c) => c.code === typed) : undefined);
	const personName = (id: number | null) => seller.people.find((p) => p.value === id)?.name ?? '';

	// The recognised code's discount, and its person when nobody was picked by hand.
	let pickedByHand = $state(false);
	$effect(() => {
		const discount = code?.discountPercent ?? null;
		if (value.discountPercent !== discount) value.discountPercent = discount;
		if (code?.salesPersonId && !pickedByHand && value.salesPersonId !== code.salesPersonId) {
			value.salesPersonId = code.salesPersonId;
		}
	});

	function pick(id: number | null) {
		pickedByHand = id !== null;
		value.salesPersonId = id;
	}

	function startSharing() {
		const first = value.salesPersonId ?? seller.me ?? seller.people[0]?.value;
		const second = seller.people.find((p) => p.value !== first)?.value;
		if (!first || !second) return;
		value.shares = [
			{ salesPersonId: first, share: 50 },
			{ salesPersonId: second, share: 50 }
		];
		value.salesPersonId = first;
	}

	function evenOut() {
		const shares = equalShares(value.shares.length);
		value.shares = value.shares.map((s, i) => ({ ...s, share: shares[i] }));
	}

	const shareTotal = $derived(
		Math.round(value.shares.reduce((s, x) => s + (Number(x.share) || 0), 0) * 100) / 100
	);

	const chosen = $derived(Boolean(value.salesPersonId || value.promoCode || value.shares.length));
</script>

{#if !open && !chosen}
	<Button
		type="button"
		variant="link"
		class="justify-self-start px-0"
		onclick={() => (open = true)}
	>
		<Plus />{seller.promoCodes ? m.commission_sale_add() : m.commission_sale_add_person()}
	</Button>
{:else}
	<div class="grid gap-4 {compact ? '' : 'sm:grid-cols-2'}">
		{#if seller.promoCodes}
			<div class="flex flex-col gap-2">
				<Label for="{idPrefix}-promo" class="flex items-center gap-2">
					<TicketPercent class="size-4 text-muted-foreground" />{m.commission_sale_code()}
				</Label>
				<div class="flex gap-2">
					<Input
						id="{idPrefix}-promo"
						class="font-mono {value.promoCode ? 'uppercase' : ''}"
						autocomplete="off"
						autocapitalize="characters"
						spellcheck={false}
						placeholder={m.commission_sale_code_placeholder()}
						aria-describedby="{idPrefix}-promo-hint"
						aria-invalid={Boolean(typed && !code)}
						bind:value={value.promoCode}
					/>
					{#if value.promoCode}
						<Button
							type="button"
							variant="ghost"
							size="icon"
							aria-label={m.commission_sale_code_clear()}
							onclick={() => {
								value.promoCode = '';
								if (!pickedByHand) value.salesPersonId = null;
							}}><X /></Button
						>
					{/if}
				</div>
				<span id="{idPrefix}-promo-hint" class="text-xs" aria-live="polite">
					{#if !typed}
						<span class="text-muted-foreground">{m.commission_sale_code_hint()}</span>
					{:else if code}
						<span class="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
							<Check class="size-3.5" />
							{[
								code.person,
								code.discountPercent
									? m.commission_sale_code_off({ percent: code.discountPercent })
									: null
							]
								.filter(Boolean)
								.join(' · ') || m.commission_sale_code_ok()}
						</span>
					{:else}
						<span class="text-destructive">{m.commission_code_unknown({ code: typed })}</span>
					{/if}
				</span>
			</div>
		{/if}

		{#if !sharing}
			<div class="flex flex-col gap-2">
				<Label for="{idPrefix}-seller" class="flex items-center gap-2">
					<UserStar class="size-4 text-muted-foreground" />{m.commission_sale_person()}
				</Label>
				<ComboboxComp
					id="{idPrefix}-seller"
					name="{idPrefix}-seller"
					label={m.commission_sale_person()}
					required={false}
					items={[{ value: 0, name: m.commission_sale_nobody() }, ...seller.people]}
					bind:value={() => value.salesPersonId ?? 0, (v) => pick(Number(v) || null)}
				/>
				<div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
					{#if seller.me && value.salesPersonId !== seller.me}
						<Button type="button" size="sm" variant="outline" onclick={() => pick(seller.me)}>
							{m.commission_sale_me()}
						</Button>
					{/if}
					{#if seller.split && seller.people.length > 1}
						<Button type="button" size="sm" variant="outline" onclick={startSharing}>
							<Users />{m.commission_sale_share()}
						</Button>
					{/if}
					{#if !value.salesPersonId && seller.creditsRecorder && seller.me}
						<span>{m.commission_sale_yours()}</span>
					{:else if code?.salesPersonId && value.salesPersonId && value.salesPersonId !== code.salesPersonId}
						<span>{m.commission_sale_over_code({ person: personName(value.salesPersonId) })}</span>
					{/if}
				</div>
			</div>
		{:else}
			<fieldset class="flex flex-col gap-2 {compact ? '' : 'sm:col-span-2'}">
				<legend class="mb-1 flex items-center gap-2 text-sm font-medium">
					<Users class="size-4 text-muted-foreground" />{m.commission_sale_shared()}
				</legend>
				{#each value.shares as share, i (i)}
					<div class="flex items-center gap-2">
						<div class="min-w-0 flex-1">
							<ComboboxComp
								id="{idPrefix}-share-{i}"
								name="{idPrefix}-share-{i}"
								label={m.commission_sale_person()}
								required
								items={seller.people}
								bind:value={() => share.salesPersonId, (v) => (share.salesPersonId = Number(v))}
							/>
						</div>
						<div class="flex w-24 items-center gap-1">
							<Input
								type="number"
								inputmode="decimal"
								min="1"
								max="100"
								step="any"
								aria-label={m.commission_sale_share_percent()}
								bind:value={share.share}
							/>
							<span class="text-sm text-muted-foreground">%</span>
						</div>
						<Button
							type="button"
							variant="ghost"
							size="icon"
							aria-label={m.commission_sale_share_remove()}
							onclick={() => {
								value.shares.splice(i, 1);
								if (value.shares.length < 2) {
									value.salesPersonId = value.shares[0]?.salesPersonId ?? null;
									value.shares = [];
								} else evenOut();
							}}><X /></Button
						>
					</div>
				{/each}
				<div class="flex flex-wrap items-center gap-2">
					<Button
						type="button"
						size="sm"
						variant="outline"
						onclick={() => {
							const next = seller.people.find(
								(p) => !value.shares.some((s) => s.salesPersonId === p.value)
							);
							if (next) {
								value.shares.push({ salesPersonId: next.value, share: 0 });
								evenOut();
							}
						}}><Plus />{m.commission_sale_share_add()}</Button
					>
					<Button type="button" size="sm" variant="ghost" onclick={evenOut}>
						{m.commission_sale_share_even()}
					</Button>
					<span
						class="text-sm tabular-nums {Math.abs(shareTotal - 100) > 0.01
							? 'text-destructive'
							: 'text-muted-foreground'}"
						role="status"
					>
						{m.commission_sale_share_total({ total: shareTotal })}
					</span>
				</div>
			</fieldset>
		{/if}
	</div>
{/if}
