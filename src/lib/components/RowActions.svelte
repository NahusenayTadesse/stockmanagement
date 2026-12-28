<script lang="ts">
	import Pencil from '@lucide/svelte/icons/pencil';
	import Eye from '@lucide/svelte/icons/eye';
	import Ban from '@lucide/svelte/icons/ban';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import ConfirmAction from '@nahu/admin-kit/components/ConfirmAction.svelte';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * The buttons at the end of a list row, always showing: open or edit the record, and take it
	 * back (cancel a draft, call off an order) after asking. Both go where the record's own page
	 * already does the work, so the rules (who may, in what state) stay in one place.
	 */
	let {
		href,
		editable = true,
		name,
		cancelAction = undefined,
		cancelLabel = m.row_cancel()
	}: {
		/** The record's page. */
		href: string | null;
		/** Whether that page lets this person change it; otherwise the button reads "Open". */
		editable?: boolean;
		/** What the question names: "Order PO-12". */
		name: string;
		/** The record's own cancel action, `/dashboard/…/12?/cancel`; leave out when it can't be. */
		cancelAction?: string;
		cancelLabel?: string;
	} = $props();
</script>

<div
	class="flex items-center justify-end gap-1"
	onclick={(e) => e.stopPropagation()}
	role="presentation"
>
	{#if href}
		<Button {href} size="sm" variant="outline">
			{#if editable}<Pencil />{m.row_edit()}{:else}<Eye />{m.row_open()}{/if}
		</Button>
	{/if}
	{#if cancelAction}
		<ConfirmAction
			action={cancelAction}
			label={cancelLabel}
			icon={Ban}
			variant="outline"
			title={m.row_cancel_title({ name })}
			description={m.row_cancel_desc()}
			confirmLabel={m.row_cancel_confirm()}
			cancelLabel={m.row_keep()}
		/>
	{/if}
</div>
