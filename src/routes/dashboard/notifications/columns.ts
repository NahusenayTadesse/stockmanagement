import { m } from '$lib/paraglide/messages.js';
import type { ColumnDef } from '@tanstack/table-core';
import { timeAgo } from '$lib/format';
import { column, stackedCell, statusCell } from '$lib/table';
import type { PageData } from './$types';

type Row = PageData['rows'][number];

export const STATE_LABELS = {
	unread: m.notify_unread,
	read: m.notify_read
};

export const columns: ColumnDef<Row>[] = [
	column('title', m.notify_col_what, ({ row }) =>
		stackedCell(row.original.title, row.original.body)
	),
	column('createdAt', m.notify_col_when, ({ row }) => timeAgo(row.original.createdAt)),
	column('state', m.notify_state, ({ row }) =>
		row.original.read
			? statusCell('approved', STATE_LABELS.read())
			: statusCell('pending', STATE_LABELS.unread())
	)
];
