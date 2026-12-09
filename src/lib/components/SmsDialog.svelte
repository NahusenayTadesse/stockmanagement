<script lang="ts">
	import ActionForm from '@nahu/admin-kit/formComponents/ActionForm.svelte';
	import MessageSquare from '@lucide/svelte/icons/message-square';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { Input } from '@nahu/admin-kit/components/ui/input/index.js';
	import { Label } from '@nahu/admin-kit/components/ui/label/index.js';
	import { Textarea } from '@nahu/admin-kit/components/ui/textarea/index.js';
	import DialogComp from '@nahu/admin-kit/formComponents/DialogComp.svelte';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * "Send by SMS": a number (prefilled with the one on file) and, when `withText`, a message to
	 * write. Posts `to` (and `text`) to `action`; the page flashes what happened.
	 */
	let {
		action,
		title = m.sales_send_by_sms(),
		phone = '',
		withText = false,
		preview = ''
	}: {
		action: string;
		title?: string;
		phone?: string | null;
		/** A message box to write in, rather than a message the system composes. */
		withText?: boolean;
		/** What the system will send, shown so the person knows before sending. */
		preview?: string;
	} = $props();

	let open = $state(false);
	let sending = $state(false);
	let text = $state('');
	const id = $props.id();
</script>

<DialogComp bind:open {title} variant="outline" IconComp={MessageSquare}>
	<ActionForm
		{action}
		class="flex flex-col gap-4"
		submit={() => {
			sending = true;
			return async ({ result, update }) => {
				await update({ reset: false });
				sending = false;
				if (result.type === 'success') {
					open = false;
					text = '';
				}
			};
		}}
	>
		<div class="flex flex-col gap-2">
			<Label for="{id}-to">{m.sales_mobile_number()}</Label>
			<Input
				id="{id}-to"
				name="to"
				type="tel"
				value={phone ?? ''}
				placeholder="0911 234 567"
				required
			/>
		</div>
		{#if withText}
			<div class="flex flex-col gap-2">
				<Label for="{id}-text">{m.sales_sms_what_message()}</Label>
				<Textarea id="{id}-text" name="text" rows={4} maxlength={300} required bind:value={text} />
				<p class="text-xs text-muted-foreground">{text.length} / 300</p>
			</div>
		{:else if preview}
			<p class="rounded-md bg-muted p-3 text-sm">{preview}</p>
		{/if}
		<Button type="submit" disabled={sending}
			>{sending ? m.common_sending() : m.common_send()}</Button
		>
	</ActionForm>
</DialogComp>
