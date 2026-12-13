import { datetime, index, int, mysqlTable, timestamp, varchar } from 'drizzle-orm/mysql-core';
import { user } from './auth';
import { orgRef } from './fields';
import { jsonText } from './json';

/**
 * What a person is told in the app: an approval waiting for them, their request decided, a
 * transfer on its way to their branch, a payment of theirs rejected. The bell in the top bar shows
 * the unread ones.
 *
 * Only the kind and its facts are stored (`params`); the words are written when it is read, in
 * the reader's language (`$lib/server/notify.ts` `NOTICES`). Written in the same database
 * transaction as the change it tells of, so a change that rolls back tells nobody.
 */
export const notification = mysqlTable(
	'notification',
	{
		id: int('id').autoincrement().primaryKey(),
		orgId: orgRef(),
		userId: varchar('user_id', { length: 255 })
			.notNull()
			.references(() => user.id, { onDelete: 'cascade' }),
		kind: varchar('kind', { length: 40 }).notNull(),
		params: jsonText('params').$type<Record<string, string | number | null>>(),
		/** The screen it is about, opened when the notification is clicked. */
		href: varchar('href', { length: 255 }),
		readAt: datetime('read_at'),
		createdAt: timestamp('created_at').defaultNow().notNull()
	},
	(table) => [
		index('notification_user_idx').on(table.userId, table.readAt),
		index('notification_org_idx').on(table.orgId)
	]
);
