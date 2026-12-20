<script lang="ts">
	import Calculator from '@lucide/svelte/icons/calculator';
	import * as Card from '@nahu/admin-kit/components/ui/card/index.js';
	import { Input } from '@nahu/admin-kit/components/ui/input/index.js';
	import { Label } from '@nahu/admin-kit/components/ui/label/index.js';
	import ComboboxComp from '@nahu/admin-kit/formComponents/ComboboxComp.svelte';
	import ImagePicker from '@nahu/admin-kit/formComponents/ImagePicker.svelte';
	import { formatETB } from '@nahu/admin-kit/global';
	import { commissionOf, ruleFor, type RuleRow } from '$lib/commissions';
	import { rateText, ruleWhat, ruleWho } from '$lib/commissionText';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * "What would this sale earn?": pick a person, an item, how many and the price, and see the rate
	 * that applies, why, and the commission — worked out exactly as posting a sale will.
	 */
	let {
		people,
		items,
		rules,
		today,
		personId = $bindable(null),
		itemId = $bindable(null)
	}: {
		people: { value: number; name: string }[];
		items: {
			value: number;
			name: string;
			description?: string;
			image: string | null;
			categoryId: number | null;
			price: number | null;
			cost: number | null;
			unit: string;
		}[];
		rules: (RuleRow & { person: string | null; item: string | null; category: string | null })[];
		today: string;
		personId?: number | null;
		itemId?: number | null;
	} = $props();

	let quantity = $state(1);
	let priceText = $state('');
	let costText = $state('');

	const it = $derived(items.find((i) => i.value === itemId));
	const price = $derived(priceText === '' ? (it?.price ?? 0) : Number(priceText) || 0);
	const cost = $derived(costText === '' ? (it?.cost ?? 0) : Number(costText) || 0);
	const rule = $derived(
		personId && it
			? ruleFor(rules, {
					salesPersonId: personId,
					itemId: it.value,
					categoryId: it.categoryId,
					day: today
				})
			: null
	);
	const sales = $derived(Math.round(price * quantity * 100) / 100);
	const amount = $derived(
		commissionOf(rule, { sales, cost: Math.round(cost * quantity * 100) / 100, quantity })
	);
	/** Other rules that would match, beaten by the one used: so the owner sees why. */
	const beaten = $derived(
		personId && it && rule
			? rules.filter(
					(r) =>
						r.id !== rule.id &&
						r.isActive !== false &&
						(r.salesPersonId === null || r.salesPersonId === personId) &&
						(r.itemId === null || r.itemId === it.value) &&
						(r.itemId !== null || r.categoryId === null || r.categoryId === it.categoryId) &&
						(!r.validFrom || today >= r.validFrom) &&
						(!r.validTo || today <= r.validTo)
				)
			: []
	);
</script>

<Card.Root>
	<Card.Header>
		<Card.Title class="flex items-center gap-2"
			><Calculator class="size-5" />{m.commission_calc_title()}</Card.Title
		>
		<Card.Description>{m.commission_calc_intro()}</Card.Description>
	</Card.Header>
	<Card.Content class="grid gap-4 md:grid-cols-2">
		<div class="flex flex-col gap-2">
			<Label for="calc-person">{m.commission_sale_person()}</Label>
			<ComboboxComp
				id="calc-person"
				name="calc-person"
				label={m.commission_sale_person()}
				required={false}
				items={people}
				bind:value={() => personId ?? undefined, (v) => (personId = Number(v) || null)}
			/>
		</div>
		<div class="flex flex-col gap-2">
			<Label for="calc-item">{m.sales_record_item()}</Label>
			<ImagePicker
				id="calc-item"
				name="calc-item"
				label={m.sales_record_item()}
				required={false}
				{items}
				bind:value={
					() => itemId ?? undefined,
					(v) => {
						itemId = Number(v) || null;
						priceText = '';
						costText = '';
					}
				}
			/>
		</div>
		<div class="grid grid-cols-2 gap-3 md:col-span-2 {it?.cost !== null ? 'sm:grid-cols-3' : ''}">
			<div class="flex flex-col gap-2">
				<Label for="calc-qty"
					>{it?.unit
						? m.commission_calc_qty({ unit: it.unit })
						: m.commission_calc_qty_plain()}</Label
				>
				<Input
					id="calc-qty"
					type="number"
					inputmode="decimal"
					min="0"
					step="any"
					bind:value={quantity}
				/>
			</div>
			<div class="flex flex-col gap-2">
				<Label for="calc-price">{m.commission_calc_price()}</Label>
				<Input
					id="calc-price"
					type="number"
					inputmode="decimal"
					min="0"
					step="any"
					placeholder={it?.price?.toString() ?? ''}
					bind:value={priceText}
				/>
			</div>
			{#if it?.cost !== null && rule?.basis === 'profit'}
				<div class="flex flex-col gap-2">
					<Label for="calc-cost">{m.commission_calc_cost()}</Label>
					<Input
						id="calc-cost"
						type="number"
						inputmode="decimal"
						min="0"
						step="any"
						placeholder={it?.cost?.toFixed(2) ?? ''}
						bind:value={costText}
					/>
				</div>
			{/if}
		</div>

		<div class="rounded-lg border bg-muted/30 p-4 md:col-span-2" aria-live="polite">
			{#if !personId || !it}
				<p class="text-sm text-muted-foreground">{m.commission_calc_pick()}</p>
			{:else if !rule}
				<p class="text-sm">{m.commission_calc_no_rule()}</p>
			{:else}
				<p class="text-sm text-muted-foreground">
					{m.commission_calc_sale({ amount: formatETB(sales) })}
				</p>
				<p class="mt-1 text-2xl font-semibold tabular-nums">{formatETB(amount)}</p>
				<p class="mt-2 text-sm">
					{m.commission_calc_rule({
						rate: rateText(rule, it.unit),
						what: ruleWhat(rule),
						who: ruleWho(rule)
					})}
				</p>
				{#if rule.basis === 'profit' && it.cost === null}
					<p class="mt-1 text-xs text-muted-foreground">{m.commission_calc_profit_note()}</p>
				{/if}
				{#if beaten.length}
					<p class="mt-2 text-xs text-muted-foreground">
						{m.commission_calc_beats({
							others: beaten
								.map((b) => `${ruleWhat(b)} · ${ruleWho(b)} (${rateText(b, it.unit)})`)
								.join('; ')
						})}
					</p>
				{/if}
			{/if}
		</div>
	</Card.Content>
</Card.Root>
