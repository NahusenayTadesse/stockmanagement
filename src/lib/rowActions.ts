import type { ColumnDef } from '@tanstack/table-core';
import { renderComponent } from '@nahu/admin-kit/components/ui/data-table/index.js';
import RowActions from '$lib/components/RowActions.svelte';

type Props = {
	href: string | null;
	editable?: boolean;
	name: string;
	cancelAction?: string;
	cancelLabel?: string;
};

/**
 * The last column of a list: Edit/Open, and Cancel where the row can still be called off.
 * `props` answers for one row; return `null` for a row with nothing to offer.
 */
export function rowActionsColumn<Row>(props: (row: Row) => Props | null): ColumnDef<Row> {
	return {
		id: 'row-actions',
		header: '',
		enableSorting: false,
		cell: ({ row }) => {
			const p = props(row.original);
			return p ? renderComponent(RowActions, p) : '';
		}
	};
}
