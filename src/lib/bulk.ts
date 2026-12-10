/**
 * What a list offers for its ticked rows, for `BulkActions`. Each action posts the ids of the
 * picked rows it applies to; the server (`$lib/server/bulk`) checks them again.
 */
import type { Component } from 'svelte';
import type { IconProps } from '@lucide/svelte';
import type { ButtonVariant } from '@nahu/admin-kit/components/ui/button/index.js';
import Power from '@lucide/svelte/icons/power';
import PowerOff from '@lucide/svelte/icons/power-off';
import Trash2 from '@lucide/svelte/icons/trash-2';
import { m } from '$lib/paraglide/messages.js';

export type BulkAction<Row> = {
	/** The form action it posts the ids to, e.g. `?/bulkDelete`. */
	action: string;
	/** On the button, for this many rows: "Delete (3)". */
	label: (count: number) => string;
	/** The question before it runs. */
	title: (count: number) => string;
	/** What will happen, under the question. */
	description?: string;
	icon?: Component<IconProps>;
	variant?: ButtonVariant;
	/** The picked rows it is for — drafts only, say. The others are left out. All by default. */
	applies?: (row: Row) => boolean;
};

/** A row's on/off flag; a list that has none counts every row as on. */
const isOn = (row: object) => (row as { status?: unknown }).status !== false;

/** Switch the picked rows on or off: each button counts only the rows it would change. */
export function activeActions<Row extends object>(): BulkAction<Row>[] {
	return [
		{
			action: '?/bulkActivate',
			label: (count) => m.common_bulk_activate({ count }),
			title: (count) => m.common_bulk_activate_title({ count }),
			description: m.common_bulk_activate_desc(),
			icon: Power,
			applies: (row) => !isOn(row)
		},
		{
			action: '?/bulkDeactivate',
			label: (count) => m.common_bulk_deactivate({ count }),
			title: (count) => m.common_bulk_deactivate_title({ count }),
			description: m.common_bulk_deactivate_desc(),
			icon: PowerOff,
			applies: isOn
		}
	];
}

/** Remove the picked rows. Offered to a super admin only, as the per-row delete is. */
export function deleteAction<Row>(): BulkAction<Row> {
	return {
		action: '?/bulkDelete',
		label: (count) => m.common_bulk_delete({ count }),
		title: (count) => m.common_bulk_delete_title({ count }),
		description: m.common_bulk_delete_desc(),
		icon: Trash2,
		variant: 'destructive'
	};
}
