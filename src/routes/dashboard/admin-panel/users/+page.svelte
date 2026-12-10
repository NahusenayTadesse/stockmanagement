<script lang="ts">
	import { useRowLink } from '$lib/rowLink';
	import { m } from '$lib/paraglide/messages.js';
	import Plus from '@lucide/svelte/icons/plus';
	import DataTable from '@nahu/admin-kit/components/Table/data-table.svelte';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import PageHeader from '@nahu/admin-kit/components/PageHeader.svelte';
	import { columns } from './columns';
	import { ACTIVE_LABELS } from '$lib/table';

	let { data } = $props();
	const rowLink = useRowLink();
</script>

<div class="flex flex-col gap-4">
	<PageHeader
		title={m.admin_users_heading({ count: data.userList.length })}
		tabTitle={m.admin_users_title()}
	>
		{#snippet actions()}
			<Button href="/dashboard/admin-panel/users/add-users" data-tour="users-add"
				><Plus /> {m.admin_users_add()}</Button
			>
		{/snippet}
	</PageHeader>

	<DataTable
		data={data.userList}
		{columns}
		fileName={m.admin_users_title()}
		facetKeys={['status', 'role', 'branch']}
		facetValueLabels={{ status: ACTIVE_LABELS }}
		tabs="status"
		rowHref={(r) => rowLink('user', r.id)}
	/>
</div>
