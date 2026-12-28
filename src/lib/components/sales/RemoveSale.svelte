<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import Undo2 from '@lucide/svelte/icons/undo-2';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { Input } from '@nahu/admin-kit/components/ui/input/index.js';
	import * as Dialog from '@nahu/admin-kit/components/ui/dialog/index.js';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * Takes back a sale made by mistake: the stock goes back, its payments stop counting, and the
	 * sale stays on record as removed. Asks why first; the reason is kept with the audit trail.
	 */
	let {
		saleId,
		label = m.sale_remove(),
		size = 'sm'
	}: { saleId: number; label?: string; size?: 'sm' | 'default' } = $props();

	let open = $state(false);
	let reason = $state('');
	let busy = $state(false);
	let problem = $state('');

	async function remove() {
		busy = true;
		problem = '';
		try {
			const res = await fetch('/dashboard/sales/remove', {
				method: 'POST',
				headers: { 'content-type': 'application/json', accept: 'application/json' },
				body: JSON.stringify({ saleId, reason })
			});
			const reply = (await res.json().catch(() => null)) as {
				ok?: boolean;
				error?: string;
			} | null;
			if (!res.ok || !reply?.ok) {
				problem = reply?.error ?? m.sale_remove_failed();
				return;
			}
			open = false;
			await invalidateAll();
		} catch {
			problem = m.sale_remove_failed();
		} finally {
			busy = false;
		}
	}
</script>

<Button
	variant="outline"
	{size}
	class="text-destructive"
	onclick={(e) => {
		e.stopPropagation();
		reason = '';
		problem = '';
		open = true;
	}}><Undo2 /> {label}</Button
>

<Dialog.Root bind:open>
	<Dialog.Content class="max-w-md">
		<Dialog.Header>
			<Dialog.Title>{m.sale_remove_title()}</Dialog.Title>
			<Dialog.Description>{m.sale_remove_help()}</Dialog.Description>
		</Dialog.Header>
		<form
			class="flex flex-col gap-3"
			onsubmit={(e) => {
				e.preventDefault();
				void remove();
			}}
		>
			<label class="flex flex-col gap-1 text-sm">
				<span>{m.sale_remove_why()}</span>
				<Input bind:value={reason} maxlength={200} autocomplete="off" required minlength={3} />
			</label>
			{#if problem}<p class="text-sm text-destructive" role="alert">{problem}</p>{/if}
			<Dialog.Footer>
				<Button type="button" variant="outline" onclick={() => (open = false)}
					>{m.sale_remove_keep()}</Button
				>
				<Button type="submit" variant="destructive" disabled={busy || reason.trim().length < 3}
					>{m.sale_remove_confirm()}</Button
				>
			</Dialog.Footer>
		</form>
	</Dialog.Content>
</Dialog.Root>
