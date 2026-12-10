<script lang="ts">
	import { toast } from 'svelte-sonner';
	import Save from '@lucide/svelte/icons/save';
	import Trash from '@lucide/svelte/icons/trash';
	import Copy from '@lucide/svelte/icons/copy';
	import ConfirmAction from '@nahu/admin-kit/components/ConfirmAction.svelte';
	import * as Card from '@nahu/admin-kit/components/ui/card/index.js';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import InputComp from '@nahu/admin-kit/formComponents/InputComp.svelte';
	import RichEditor from '@nahu/admin-kit/formComponents/RichEditor.svelte';
	import LoadingBtn from '@nahu/admin-kit/formComponents/LoadingBtn.svelte';
	import Errors from '@nahu/admin-kit/formComponents/Errors.svelte';
	import { createForm } from '@nahu/admin-kit/forms/createForm';
	import { localToday } from '@nahu/admin-kit/time';
	import type { SuperValidated } from 'sveltekit-superforms';
	import WarrantyCertificate from '$lib/components/warranty/WarrantyCertificate.svelte';
	import { warrantySchema, type WarrantyForm } from '$lib/schemas/warranty';
	import {
		WARRANTY_PLACEHOLDERS,
		accentChoices,
		fillPlaceholders,
		placeholderHints
	} from '$lib/warranty';
	import { addMonths } from '$lib/billing';
	import { ethiopianDay } from '$lib/format';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * One template's form, beside a live preview of the certificate it prints. The page mounts a
	 * fresh one for each template, so the editor never shows the last one's text.
	 */
	let {
		data
	}: {
		data: {
			form: SuperValidated<WarrantyForm>;
			selectedId: number | null;
			business: {
				name: string;
				logo: string | null;
				address: string | null;
				phone: string | null;
				tin: string | null;
			};
		};
	} = $props();

	// svelte-ignore state_referenced_locally
	const editor = createForm(data.form, warrantySchema, {
		resetForm: false,
		// Its own id per template: the page swaps one editor for the next, and for a moment both exist.
		id: `warranty-${data.selectedId ?? 'new'}`
	});
	const form = editor.form;
	const errors = editor.errors;
	const allErrors = editor.allErrors;
	const delayed = editor.delayed;

	const isNew = $derived(data.selectedId === null);
	const hints = placeholderHints();

	/** The preview's made-up sale: the business is real, the customer and goods are samples. */
	const today = localToday();
	const sample = $derived({
		customer: { name: m.sales_warranty_sample_customer(), phone: '0911 234 567' },
		invoice: 'SAL-000123',
		products: [
			{
				id: 1,
				name: m.sales_warranty_sample_phone(),
				sku: 'ITM-0001',
				serials: ['356789104512345'],
				quantity: 1,
				unit: null,
				months: 12,
				from: today,
				until: addMonths(today, 12)
			},
			{
				id: 2,
				name: m.sales_warranty_sample_charger(),
				sku: 'ITM-0002',
				serials: [],
				quantity: 1,
				unit: null,
				months: 6,
				from: today,
				until: addMonths(today, 6)
			}
		]
	});
	const previewBody = $derived(
		fillPlaceholders($form.body ?? '', {
			customer: sample.customer.name,
			business: data.business.name,
			invoice: sample.invoice,
			date: ethiopianDay(today),
			branch: data.business.name
		})
	);

	/** The preview is the A4 sheet itself, scaled to the card: 210 mm is 794 CSS pixels. */
	let previewWidth = $state(0);
	const zoom = $derived(previewWidth ? Math.min(1, (previewWidth - 2) / 794) : 0.5);

	async function copy(name: string) {
		try {
			await navigator.clipboard.writeText(`{${name}}`);
			toast.success(m.sales_warranty_copied({ placeholder: `{${name}}` }));
		} catch {
			toast.error(m.sales_warranty_copy_failed());
		}
	}
</script>

<div class="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
	<Card.Root>
		<Card.Header>
			<Card.Title>{isNew ? m.sales_warranty_new() : $form.name}</Card.Title>
			<Card.Description>{m.sales_warranty_editor_intro()}</Card.Description>
		</Card.Header>
		<Card.Content>
			<form
				id="warranty-form"
				method="POST"
				action="?/save"
				use:editor.enhance
				class="flex flex-col gap-4"
			>
				<Errors allErrors={$allErrors} />
				{#if $form.id}<input type="hidden" name="id" value={$form.id} />{/if}
				<div class="grid gap-4 sm:grid-cols-2">
					<InputComp
						{form}
						{errors}
						name="name"
						label={m.sales_warranty_name()}
						placeholder={m.sales_warranty_name_placeholder()}
						description={m.sales_warranty_name_desc()}
						required
					/>
					<InputComp
						{form}
						{errors}
						name="title"
						label={m.sales_warranty_heading()}
						description={m.sales_warranty_heading_desc()}
						required
					/>
				</div>
				<div class="grid gap-4 sm:grid-cols-2">
					<InputComp
						{form}
						{errors}
						name="accent"
						type="select"
						label={m.sales_warranty_colour()}
						items={accentChoices()}
					/>
					<!-- The kit capitalises field labels; this one is a sentence. -->
					<div style:--kit-field-label-transform="none">
						<InputComp
							{form}
							{errors}
							name="isDefault"
							type="checkboxSingle"
							label={m.sales_warranty_default()}
							placeholder={m.sales_warranty_make_default()}
						/>
					</div>
				</div>

				<RichEditor
					name="body"
					bind:value={$form.body}
					label={m.sales_warranty_terms()}
					description={m.sales_warranty_terms_desc()}
					error={$errors.body?.[0] ?? ''}
					contentClass="warranty-rich"
					minHeight="22rem"
				/>

				<div class="flex flex-col gap-2 rounded-md border bg-muted/40 p-3">
					<p class="text-sm font-medium">{m.sales_warranty_placeholders()}</p>
					<p class="text-xs text-muted-foreground">{m.sales_warranty_placeholders_desc()}</p>
					<ul class="flex flex-col gap-1.5">
						{#each WARRANTY_PLACEHOLDERS as name (name)}
							<li class="flex flex-wrap items-center gap-2 text-sm">
								<Button
									type="button"
									size="sm"
									variant="outline"
									class="h-7 font-mono text-xs"
									onclick={() => copy(name)}
									aria-label={m.sales_warranty_copy({ placeholder: `{${name}}` })}
									><Copy class="size-3" />{`{${name}}`}</Button
								>
								<span class="text-muted-foreground">{hints[name]}</span>
							</li>
						{/each}
					</ul>
				</div>
			</form>
			<!-- Outside the form: the delete is a form of its own. -->
			<div class="mt-4 flex flex-wrap items-center gap-2">
				<Button type="submit" form="warranty-form">
					{#if $delayed}<LoadingBtn name={m.common_saving()} />{:else}<Save />
						{m.common_save()}{/if}
				</Button>
				{#if data.selectedId}
					<ConfirmAction
						action="?/delete"
						fields={{ id: data.selectedId }}
						label={m.common_delete()}
						icon={Trash}
						variant="outline"
						title={m.sales_warranty_delete_title({ name: $form.name })}
						description={m.sales_warranty_delete_body()}
					/>
				{/if}
			</div>
		</Card.Content>
	</Card.Root>

	<Card.Root class="xl:sticky xl:top-4">
		<Card.Header>
			<Card.Title>{m.sales_warranty_preview()}</Card.Title>
			<Card.Description>{m.sales_warranty_preview_desc()}</Card.Description>
		</Card.Header>
		<Card.Content>
			<!-- Measured on an empty strip: the sheet's own box grows with the zoom, and measuring it
			     would set off another resize from inside the observer. -->
			<div bind:clientWidth={previewWidth} aria-hidden="true"></div>
			<div class="overflow-hidden rounded-sm border shadow-sm">
				<div style:zoom>
					<WarrantyCertificate
						business={data.business}
						title={$form.title || m.sales_warranty_heading()}
						body={previewBody}
						accent={$form.accent ?? 'navy'}
						number="W-{sample.invoice}"
						invoice={sample.invoice}
						soldOn={today}
						branch={data.business.name}
						customer={sample.customer}
						products={sample.products}
					/>
				</div>
			</div>
		</Card.Content>
	</Card.Root>
</div>

<style>
	/* The editor shows the terms the way the certificate prints them. */
	:global(.warranty-rich h2),
	:global(.warranty-rich h3),
	:global(.warranty-rich h4) {
		font-weight: 700;
		font-size: 0.85rem;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		margin: 0.9rem 0 0.4rem;
	}
	:global(.warranty-rich p) {
		margin: 0 0 0.5rem;
	}
	:global(.warranty-rich ol) {
		list-style: decimal;
		padding-left: 1.4rem;
		margin-bottom: 0.5rem;
	}
	:global(.warranty-rich ul) {
		list-style: disc;
		padding-left: 1.4rem;
		margin-bottom: 0.5rem;
	}
	:global(.warranty-rich li) {
		margin-bottom: 0.2rem;
	}
	:global(.warranty-rich blockquote) {
		border-left: 3px solid var(--border);
		padding-left: 0.75rem;
		color: var(--muted-foreground);
	}
</style>
