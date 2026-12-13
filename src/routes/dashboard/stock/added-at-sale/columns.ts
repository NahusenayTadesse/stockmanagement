import { m } from '$lib/paraglide/messages.js';
import type { ColumnDef } from '@tanstack/table-core';
import { ethiopianDateTime } from '@nahu/admin-kit/tableCells';
import { qty } from '$lib/format';
import {
	column,
	dateColumn,
	linkColumn,
	moneyColumn,
	RIGHT,
	stackedCell,
	statusCell,
	textColumn
} from '$lib/table';
import type { PageData } from './$types';

type Row = PageData['rows'][number];

export const STATE_LABELS = {
	to_check: m.stock_added_at_sale_to_check,
	checked: m.stock_added_at_sale_checked_state
};

export const columns: ColumnDef<Row>[] = [
	dateColumn('docDate', m.common_date),
	linkColumn('item', m.common_item, 'item', (r) => ({ id: r.itemId, name: r.item })),
	column(
		'quantity',
		m.stock_added_at_sale_added,
		({ row }) =>
			stackedCell(
				qty(row.original.quantity, row.original.unit),
				row.original.serials?.split('\n').join(', ')
			),
		RIGHT
	),
	moneyColumn('value', m.stock_added_at_sale_value),
	textColumn('location', m.common_location),
	textColumn('soldBy', m.stock_added_at_sale_sold_by),
	linkColumn('saleNumber', m.stock_added_at_sale_sale, 'sale', (r) => ({
		id: r.saleId,
		name: r.saleNumber ?? ''
	})),
	linkColumn('number', m.stock_added_at_sale_adjustment, 'document', (r) => ({
		id: r.id,
		name: r.number ?? ''
	})),
	column('state', m.common_status, ({ row }) =>
		row.original.checkedAt
			? statusCell('approved', STATE_LABELS.checked())
			: statusCell('pending', STATE_LABELS.to_check())
	),
	column('checkedAt', m.stock_added_at_sale_checked_by, ({ row }) =>
		row.original.checkedAt
			? stackedCell(row.original.checkedBy, ethiopianDateTime(row.original.checkedAt))
			: ''
	)
];
