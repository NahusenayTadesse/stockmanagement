import { int, mysqlTable, timestamp, varchar, index } from 'drizzle-orm/mysql-core';

import { jsonText } from './json';

export { jsonText };
import { user } from './auth';

/** The kit's audit trail (`recordAudit`). Columns are the ones the kit writes. */
export const auditLog = mysqlTable(
	'audit_log',
	{
		id: int('id').autoincrement().primaryKey(),
		userId: varchar('user_id', { length: 255 }).references(() => user.id, { onDelete: 'set null' }),
		action: varchar('action', { length: 20 }).notNull(),
		tableName: varchar('table_name', { length: 64 }).notNull(),
		recordId: varchar('record_id', { length: 64 }).notNull(),
		changes: jsonText('changes'),
		ipAddress: varchar('ip_address', { length: 45 }),
		branchId: int('branch_id'),
		createdAt: timestamp('created_at').defaultNow().notNull()
	},
	(table) => [index('audit_table_record_idx').on(table.tableName, table.recordId)]
);
