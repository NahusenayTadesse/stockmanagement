<script lang="ts">
	import type { SuperForm } from 'sveltekit-superforms';
	import InputComp from '@nahu/admin-kit/formComponents/InputComp.svelte';
	import { Button } from '@nahu/admin-kit/components/ui/button/index.js';
	import { m } from '$lib/paraglide/messages.js';

	/** A requisition's header, shared by "new requisition" and the draft's edit dialog. */
	let {
		form,
		errors,
		locations,
		departments
	}: {
		form: SuperForm<Record<string, unknown>>['form'];
		errors: SuperForm<Record<string, unknown>>['errors'];
		locations: { value: number; name: string }[];
		/** Departments that have asked before, offered as suggestions. */
		departments: string[];
	} = $props();
</script>

<div class="flex flex-col gap-1">
	<InputComp
		{form}
		{errors}
		name="department"
		label={m.purchasing_col_department()}
		placeholder={m.purchasing_f_department_ph()}
		required
	/>
	{#if departments.length}
		<div class="flex flex-wrap gap-1">
			{#each departments as d (d)}
				<Button
					variant="outline"
					size="sm"
					class="h-auto rounded-full px-2 py-0.5 text-xs font-normal text-muted-foreground shadow-none"
					onclick={() => ($form.department = d)}>{d}</Button
				>
			{/each}
		</div>
	{/if}
</div>
<InputComp
	{form}
	{errors}
	name="locationId"
	type="combo"
	label={m.purchasing_col_from_store()}
	items={locations}
	required
/>
<InputComp {form} {errors} name="requestDate" type="date" label={m.common_date()} year required />
<InputComp
	{form}
	{errors}
	name="neededBy"
	type="date"
	label={m.purchasing_f_needed_by_opt()}
	year
	futureDays
/>
<InputComp {form} {errors} name="note" type="textarea" rows={3} label={m.purchasing_f_note_opt()} />
