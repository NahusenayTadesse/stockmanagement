import {
	date,
	decimal,
	index,
	int,
	mysqlEnum,
	mysqlTable,
	timestamp,
	uniqueIndex,
	varchar,
	type AnyMySqlColumn
} from 'drizzle-orm/mysql-core';
import { user } from './auth';
import { category, item } from './catalog';
import { stockDocument, stockDocumentLine } from './stock';
import { customer } from './customers';
import { transactions } from './money';
import { orgRef, secureFields } from './fields';
import { COMMISSION_BASES, COMMISSION_ENTRY_KINDS } from '../../../constants';

/**
 * Someone who brings in sales and may earn a commission on them: a member of staff (linked to
 * their login, `userId`) or an outsider — a broker (ደላላ), an agent, a regular customer who sends
 * friends — known only by name and phone. Which of the two a business allows is its own choice
 * (`CommissionSettings`).
 */
export const salesPerson = mysqlTable(
	'sales_person',
	{
		id: int('id').autoincrement().primaryKey(),
		orgId: orgRef(),
		name: varchar('name', { length: 160 }).notNull(),
		phone: varchar('phone', { length: 40 }),
		/** Staff: their login. Empty: someone from outside the business. */
		userId: varchar('user_id', { length: 255 }).references(() => user.id, {
			onDelete: 'set null'
		}),
		/**
		 * A customer who brings friends (a referral): their customer record. Their name and phone
		 * are the customer's. Empty: not a customer.
		 */
		customerId: int('customer_id').references(() => customer.id, { onDelete: 'set null' }),
		/** What they should sell in a month, before VAT. Empty: no target. */
		monthlyTarget: decimal('monthly_target', { precision: 14, scale: 2, mode: 'number' }),
		/** For an outsider's payouts: their TIN, when they gave one. */
		tin: varchar('tin', { length: 20 }),
		note: varchar('note', { length: 255 }),
		...secureFields
	},
	(table) => [
		index('sales_person_org_idx').on(table.orgId),
		uniqueIndex('sales_person_org_user_idx').on(table.orgId, table.userId),
		uniqueIndex('sales_person_org_customer_idx').on(table.orgId, table.customerId)
	]
);

/**
 * A code typed at a sale. It says who brought the customer in (`salesPersonId`), gives the
 * customer a discount (`discountPercent`), or both. Always optional at a sale.
 */
export const promoCode = mysqlTable(
	'promo_code',
	{
		id: int('id').autoincrement().primaryKey(),
		orgId: orgRef(),
		/** Kept upper case, so `abel10` and `ABEL10` are the same code. */
		code: varchar('code', { length: 40 }).notNull(),
		salesPersonId: int('sales_person_id').references((): AnyMySqlColumn => salesPerson.id, {
			onDelete: 'set null'
		}),
		/** Percent off every line's price. Empty: no discount, the code only says who sold. */
		discountPercent: decimal('discount_percent', { precision: 5, scale: 2, mode: 'number' }),
		validFrom: date('valid_from', { mode: 'string' }),
		validTo: date('valid_to', { mode: 'string' }),
		/** How many sales may use it. Empty: no limit. */
		maxUses: int('max_uses'),
		note: varchar('note', { length: 255 }),
		...secureFields
	},
	(table) => [uniqueIndex('promo_code_org_code_idx').on(table.orgId, table.code)]
);

/**
 * How much commission a sale line earns. A rule may be for everyone or one person, and for every
 * product, a category or one item; the most specific rule that matches a line wins
 * (`$lib/commissions` → `ruleFor`). Rates change by adding a rule from a date, or editing one:
 * what was already earned is stored (`commission_entry`) and never recalculated.
 */
export const commissionRule = mysqlTable(
	'commission_rule',
	{
		id: int('id').autoincrement().primaryKey(),
		orgId: orgRef(),
		/** Empty: everyone. */
		salesPersonId: int('sales_person_id').references((): AnyMySqlColumn => salesPerson.id, {
			onDelete: 'cascade'
		}),
		/** Empty with no category: every product. */
		itemId: int('item_id').references(() => item.id, { onDelete: 'cascade' }),
		categoryId: int('category_id').references(() => category.id, { onDelete: 'cascade' }),
		/** Percent of the sale, percent of the profit, a fixed amount per unit, or nothing. */
		basis: mysqlEnum('basis', COMMISSION_BASES).notNull(),
		/** Percent for `sale`/`profit`; birr per base unit for `fixed`; unused for `none`. */
		rate: decimal('rate', { precision: 14, scale: 4, mode: 'number' }).notNull().default(0),
		validFrom: date('valid_from', { mode: 'string' }),
		validTo: date('valid_to', { mode: 'string' }),
		note: varchar('note', { length: 255 }),
		...secureFields
	},
	(table) => [index('commission_rule_org_idx').on(table.orgId)]
);

/**
 * A bonus for reaching a month's sales: when someone's sales in a month (before VAT, less
 * returns) reach `threshold`, they earn `bonusPercent` of that month's sales, or `bonusAmount`.
 * Only the highest tier reached counts. A person's own tiers replace the business's.
 */
export const commissionTier = mysqlTable(
	'commission_tier',
	{
		id: int('id').autoincrement().primaryKey(),
		orgId: orgRef(),
		salesPersonId: int('sales_person_id').references((): AnyMySqlColumn => salesPerson.id, {
			onDelete: 'cascade'
		}),
		threshold: decimal('threshold', { precision: 14, scale: 2, mode: 'number' }).notNull(),
		bonusPercent: decimal('bonus_percent', { precision: 7, scale: 4, mode: 'number' }),
		bonusAmount: decimal('bonus_amount', { precision: 14, scale: 2, mode: 'number' }),
		...secureFields
	},
	(table) => [index('commission_tier_org_idx').on(table.orgId)]
);

/**
 * What one person earned (or lost), line by line: written when a sale or a return is posted, a
 * month's bonus when it is paid, and an adjustment by hand. Stored, so a rate changed later never
 * changes what was already earned. `payoutId` is the payment that paid it; voiding that payment
 * makes it owed again.
 */
export const commissionEntry = mysqlTable(
	'commission_entry',
	{
		id: int('id').autoincrement().primaryKey(),
		orgId: orgRef(),
		salesPersonId: int('sales_person_id')
			.notNull()
			.references((): AnyMySqlColumn => salesPerson.id, { onDelete: 'restrict' }),
		kind: mysqlEnum('kind', COMMISSION_ENTRY_KINDS).notNull(),
		/** The sale or return. Empty on a bonus or an adjustment. */
		documentId: int('document_id').references((): AnyMySqlColumn => stockDocument.id, {
			onDelete: 'cascade'
		}),
		documentLineId: int('document_line_id').references((): AnyMySqlColumn => stockDocumentLine.id, {
			onDelete: 'cascade'
		}),
		itemId: int('item_id').references(() => item.id, { onDelete: 'set null' }),
		ruleId: int('rule_id').references((): AnyMySqlColumn => commissionRule.id, {
			onDelete: 'set null'
		}),
		basis: mysqlEnum('basis', COMMISSION_BASES),
		rate: decimal('rate', { precision: 14, scale: 4, mode: 'number' }),
		/** Before VAT: what the line sold for (less a return's). */
		sales: decimal('sales', { precision: 14, scale: 2, mode: 'number' }).notNull().default(0),
		/** What the goods cost, for a commission on profit. */
		cost: decimal('cost', { precision: 14, scale: 2, mode: 'number' }).notNull().default(0),
		/** In the item's base unit. Negative on a return. */
		quantity: decimal('quantity', { precision: 18, scale: 4, mode: 'number' }),
		/** Signed: a return or a correction takes commission back. */
		amount: decimal('amount', { precision: 14, scale: 2, mode: 'number' }).notNull(),
		/** The day it was earned: the sale's or return's date. */
		earnedOn: date('earned_on', { mode: 'string' }).notNull(),
		/** A bonus: the month it was for, `YYYY-MM` in the Ethiopian calendar. */
		month: varchar('month', { length: 7 }),
		/** Several people sharing a sale: this person's share of it, in percent. */
		share: decimal('share', { precision: 5, scale: 2, mode: 'number' }).notNull().default(100),
		note: varchar('note', { length: 255 }),
		payoutId: int('payout_id').references((): AnyMySqlColumn => transactions.id, {
			onDelete: 'set null'
		}),
		createdBy: varchar('created_by', { length: 255 }).references(() => user.id, {
			onDelete: 'set null'
		}),
		createdAt: timestamp('created_at').defaultNow().notNull()
	},
	(table) => [
		index('commission_entry_person_idx').on(table.orgId, table.salesPersonId, table.earnedOn),
		index('commission_entry_document_idx').on(table.documentId),
		index('commission_entry_payout_idx').on(table.payoutId)
	]
);

/**
 * A sale shared by several people (Settings: split credit on): each one's share in percent. The
 * sale's `salesPersonId` is the first of them; a sale with one person has no rows here.
 */
export const saleShare = mysqlTable(
	'sale_share',
	{
		id: int('id').autoincrement().primaryKey(),
		orgId: orgRef(),
		documentId: int('document_id')
			.notNull()
			.references((): AnyMySqlColumn => stockDocument.id, { onDelete: 'cascade' }),
		salesPersonId: int('sales_person_id')
			.notNull()
			.references((): AnyMySqlColumn => salesPerson.id, { onDelete: 'restrict' }),
		share: decimal('share', { precision: 5, scale: 2, mode: 'number' }).notNull()
	},
	(table) => [uniqueIndex('sale_share_doc_person_idx').on(table.documentId, table.salesPersonId)]
);
