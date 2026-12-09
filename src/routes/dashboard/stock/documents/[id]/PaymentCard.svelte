<script lang="ts">
	import { useKit } from '@nahu/admin-kit/context';
	import ActionForm from '@nahu/admin-kit/formComponents/ActionForm.svelte';
	import { m } from '$lib/paraglide/messages.js';
	import { resolve } from '$app/paths';
	import FileText from '@lucide/svelte/icons/file-text';
	import Unlink from '@lucide/svelte/icons/unlink';
	import * as Card from '@nahu/admin-kit/components/ui/card/index.js';
	import { Badge } from '@nahu/admin-kit/components/ui/badge/index.js';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { fileUrl } from '@nahu/admin-kit/files';
	import type { PageData } from './$types';
	import PaymentForms from './PaymentForms.svelte';
	import { ethiopianDay, signedAmount } from '$lib/format';

	let { pay, canManage }: { pay: PageData['pay']; canManage: boolean } = $props();
	const kit = useKit();

	const p = $derived(pay.payment);
</script>

<Card.Root>
	<Card.Header>
		<Card.Title>{m.stock_payment()}</Card.Title>
		<Card.Description>{m.stock_payment_hint()}</Card.Description>
	</Card.Header>
	<Card.Content class="flex flex-col gap-4">
		{#if p}
			<div class="flex flex-wrap items-start justify-between gap-4">
				<div class="flex flex-col gap-1">
					<a
						class="text-lg font-semibold hover:underline {p.status === 'void'
							? 'text-muted-foreground line-through'
							: ''}"
						href={kit.canOpen('/dashboard/transactions')
							? resolve('/dashboard/transactions/[id]', { id: String(p.id) })
							: undefined}
					>
						{signedAmount(p.direction, p.amount)}
					</a>
					<p class="text-sm text-muted-foreground">
						{ethiopianDay(p.occurredOn)}
						{#if p.method}· {p.method}{/if}
						{#if p.party}· {p.party}{/if}
					</p>
					<p class="text-sm">
						{#if p.reference}{m.stock_payment_ref()}
							<span class="font-mono">{p.reference}</span>{/if}
						{#if p.receiptNumber}· {m.stock_payment_receipt({ number: p.receiptNumber })}{/if}
					</p>
					<div>
						<Badge
							variant={p.status === 'verified'
								? 'default'
								: p.status === 'void'
									? 'destructive'
									: 'secondary'}
						>
							{p.status === 'recorded'
								? m.stock_payment_not_verified()
								: p.status === 'verified'
									? m.stock_payment_verified()
									: m.stock_payment_void()}
						</Badge>
					</div>
				</div>
				{#if canManage}
					<ActionForm action="?/unlinkTransaction">
						<Button type="submit" variant="ghost" size="sm"><Unlink /> {m.stock_unlink()}</Button>
					</ActionForm>
				{/if}
			</div>
			{#if pay.otherPayments.length}
				<ul class="flex flex-col gap-1 text-sm">
					{#each pay.otherPayments as o (o.id)}
						<li>
							<a
								class="font-medium hover:underline {o.status === 'void'
									? 'text-muted-foreground line-through'
									: ''}"
								href={kit.canOpen('/dashboard/transactions')
									? resolve('/dashboard/transactions/[id]', { id: String(o.id) })
									: undefined}>{signedAmount(o.direction, o.amount)}</a
							>
							<span class="text-muted-foreground"
								>{o.method ? ` · ${o.method}` : ''}{o.reference ? ` · ${o.reference}` : ''}</span
							>
						</li>
					{/each}
				</ul>
			{/if}
			{#if pay.paymentFiles.length}
				<div class="flex flex-wrap gap-2">
					{#each pay.paymentFiles as file (file.fileName)}
						<a
							href={resolve('/dashboard/files/[name]', { name: file.fileName })}
							target="_blank"
							rel="noopener"
							class="block rounded border"
						>
							{#if file.mimeType?.startsWith('image/')}
								<img
									src={fileUrl(file.fileName)}
									alt={m.stock_payment_attachment()}
									class="h-20 w-20 rounded object-cover"
								/>
							{:else}
								<div class="flex h-20 w-20 items-center justify-center bg-muted">
									<FileText class="text-muted-foreground" />
								</div>
							{/if}
						</a>
					{/each}
				</div>
			{/if}
		{:else}
			<p class="text-muted-foreground">{m.stock_no_payment()}</p>
			{#if pay.canPay}
				<PaymentForms
					paymentForm={pay.paymentForm}
					linkForm={pay.linkForm}
					methods={pay.methods}
					branches={pay.branches}
					suppliers={pay.suppliers}
					customers={pay.customers}
					linkable={pay.linkable}
					suggestedAmount={pay.suggestedAmount}
					totals={pay.totals}
					withholding={pay.withholding}
				/>
			{/if}
		{/if}
	</Card.Content>
</Card.Root>
