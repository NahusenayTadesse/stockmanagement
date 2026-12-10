import { boolean, int, mediumtext, mysqlEnum, mysqlTable, varchar } from 'drizzle-orm/mysql-core';
import { orgRef, secureFields } from './fields';
import { WARRANTY_ACCENTS } from '../../../constants';

/**
 * The wording of the business's warranty certificate, written once in Settings and printed for
 * every sale of an item with a warranty. A business may keep several (phones, appliances…); the
 * default one is printed unless another is picked. With none, the built-in wording is used.
 */
export const warrantyTemplate = mysqlTable('warranty_template', {
	id: int('id').autoincrement().primaryKey(),
	orgId: orgRef(),
	/** What the business calls it in Settings: "Phones, 12 months". Not printed. */
	name: varchar('name', { length: 80 }).notNull(),
	/** The heading on the paper: "Warranty Certificate". */
	title: varchar('title', { length: 120 }).notNull(),
	/** The statement and terms, as sanitised rich text with `{customer}`-style placeholders. */
	body: mediumtext('body').notNull(),
	/** The colour of the frame and headings. */
	accent: mysqlEnum('accent', WARRANTY_ACCENTS).notNull().default('navy'),
	isDefault: boolean('is_default').notNull().default(false),
	...secureFields
});
