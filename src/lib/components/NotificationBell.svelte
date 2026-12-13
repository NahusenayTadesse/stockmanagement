<script lang="ts">
	import Bell from '@lucide/svelte/icons/bell';
	import CheckCheck from '@lucide/svelte/icons/check-check';
	import * as DropdownMenu from '@nahu/admin-kit/components/ui/dropdown-menu/index.js';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import ActionForm from '@nahu/admin-kit/formComponents/ActionForm.svelte';
	import { resolve } from '$app/paths';
	import { timeAgo } from '$lib/format';
	import { m } from '$lib/paraglide/messages.js';

	/**
	 * The bell in the top bar: how many notifications are unread, and the latest few. Opening one
	 * marks it read and goes to what it is about (`/dashboard/notifications/[id]`). Built from the
	 * kit's dropdown menu and button: the kit's shell has no bell.
	 */
	type Item = { id: number; title: string; body: string; read: boolean; createdAt: Date };
	let { unread, latest }: { unread: number; latest: Item[] } = $props();

	let readAllForm = $state<HTMLFormElement>();
	const label = $derived(unread ? m.notify_bell_unread({ count: unread }) : m.notify_bell());
</script>

<DropdownMenu.Root>
	<DropdownMenu.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="ghost"
				size="icon"
				class="relative"
				aria-label={label}
				title={label}
				data-tour="notifications"
			>
				<Bell />
				{#if unread}
					<span
						class="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] leading-none font-semibold text-white"
						aria-hidden="true">{unread > 99 ? '99+' : unread}</span
					>
				{/if}
			</Button>
		{/snippet}
	</DropdownMenu.Trigger>
	<DropdownMenu.Content align="end" class="w-80 max-w-[calc(100vw-1rem)]">
		<DropdownMenu.Label class="flex items-center justify-between gap-2">
			<span>{m.notify_title()}</span>
			{#if unread}
				<Button
					variant="ghost"
					size="sm"
					class="h-7 px-2 text-xs"
					onclick={() => readAllForm?.requestSubmit()}
				>
					<CheckCheck />
					{m.notify_mark_all()}
				</Button>
			{/if}
		</DropdownMenu.Label>
		<DropdownMenu.Separator />
		{#each latest as item (item.id)}
			<DropdownMenu.Item>
				{#snippet child({ props })}
					<a
						{...props}
						href={resolve('/dashboard/notifications/[id]', { id: String(item.id) })}
						data-sveltekit-preload-data="off"
						class="flex items-start gap-2 {props.class ?? ''}"
					>
						<span
							class="mt-1.5 size-2 shrink-0 rounded-full {item.read
								? 'bg-transparent'
								: 'bg-primary'}"
							aria-hidden="true"
						></span>
						<span class="flex min-w-0 flex-col gap-0.5">
							<span class="text-sm {item.read ? '' : 'font-semibold'}">{item.title}</span>
							{#if item.body}
								<span class="line-clamp-2 text-xs text-muted-foreground">{item.body}</span>
							{/if}
							<span class="text-xs text-muted-foreground">{timeAgo(item.createdAt)}</span>
						</span>
					</a>
				{/snippet}
			</DropdownMenu.Item>
		{:else}
			<p class="px-2 py-4 text-center text-sm text-muted-foreground">{m.notify_none()}</p>
		{/each}
		<DropdownMenu.Separator />
		<DropdownMenu.Item>
			{#snippet child({ props })}
				<a {...props} href={resolve('/dashboard/notifications')}>{m.notify_see_all()}</a>
			{/snippet}
		</DropdownMenu.Item>
	</DropdownMenu.Content>
</DropdownMenu.Root>

<ActionForm bind:element={readAllForm} action="/dashboard/notifications?/readAll" hidden
></ActionForm>
