import {
	date,
	datetime,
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
import { branch } from './locations';
import { supplier } from './suppliers';
import { customer } from './customers';
import { stockDocument } from './stock';
import { posShift } from './sales';
import { salesPerson } from './commissions';
import { deletionFields, lesserFields, orgRef, secureFields } from './fields';
import {
	PAYMENT_KINDS,
	TAX_KINDS,
	TRANSACTION_DIRECTIONS,
	TRANSACTION_PURPOSES,
	TRANSACTION_STATUSES
} from '../../../constants';

/** How money moves: Cash, Telebirr, CBE Birr, a bank account, cheques. Each business keeps its own list. */
export const paymentMethod = mysqlTable(
	'payment_method',
	{
		id: int('id').autoincrement().primaryKey(),
		orgId: orgRef(),
		name: varchar('name', { length: 60 }).notNull(),
		kind: mysqlEnum('kind', PAYMENT_KINDS).notNull().default('other'),
		/** The business's own account or wallet number, for matching statements. */
		accountNumber: varchar('account_number', { length: 60 }),
		/** Whose account it is, shown beside the number when a seller picks where money went. */
		accountHolder: varchar('account_holder', { length: 100 }),
		/** Where it comes in the list a seller picks from: lowest first. */
		sortOrder: int('sort_order').notNull().default(0),
		/**
		 * What it held on `openingDate`, before the first movement counted here: the cash in the
		 * drawer, the bank balance on the day the business started using the app. The balance is
		 * this plus money in less money out from that day on — never stored.
		 */
		openingBalance: decimal('opening_balance', { precision: 14, scale: 2, mode: 'number' })
			.notNull()
			.default(0),
		/** Empty: the opening balance is from the start, and every movement counts. */
		openingDate: date('opening_date', { mode: 'string' }),
		...lesserFields
	},
	(table) => [uniqueIndex('payment_method_org_name_idx').on(table.orgId, table.name)]
);

/**
 * What an expense was for: rent, salaries, transport. Each business keeps its own list, starting
 * from `DEFAULT_EXPENSE_CATEGORIES`, so the profit report can say where the money went.
 */
export const expenseCategory = mysqlTable(
	'expense_category',
	{
		id: int('id').autoincrement().primaryKey(),
		orgId: orgRef(),
		name: varchar('name', { length: 100 }).notNull(),
		/** Shown instead of `name` to someone reading the app in Amharic. Optional. */
		nameAm: varchar('name_am', { length: 100 }),
		...lesserFields
	},
	(table) => [uniqueIndex('expense_category_org_name_idx').on(table.orgId, table.name)]
);

/**
 * One movement of money, in or out. Anything that involves money — a stock document now, sales
 * and purchase invoices, expenses and leases later — points here with a nullable
 * `transaction_id`, so every birr the business moved can be listed, filtered and totalled in one
 * place.
 *
 * Never deleted: a mistake is voided with a reason, so the record of what was entered survives.
 * `verified` means somebody checked the money really arrived or left — the bank statement or the
 * Telebirr SMS, not only a screenshot — and must be somebody other than whoever recorded it.
 */
export const transactions = mysqlTable(
	'transactions',
	{
		id: int('id').autoincrement().primaryKey(),
		orgId: orgRef(),
		branchId: int('branch_id').references(() => branch.id, { onDelete: 'set null' }),
		direction: mysqlEnum('direction', TRANSACTION_DIRECTIONS).notNull(),
		/** Always positive; `direction` says which way. */
		amount: decimal('amount', { precision: 14, scale: 2, mode: 'number' }).notNull(),
		/** The day the money moved, which is not when it was typed in. */
		occurredOn: date('occurred_on', { mode: 'string' }).notNull(),
		paymentMethodId: int('payment_method_id').references(() => paymentMethod.id, {
			onDelete: 'set null'
		}),
		purpose: mysqlEnum('purpose', TRANSACTION_PURPOSES).notNull().default('other'),
		/** An expense's category (`purpose` = expense). Empty on anything else, and on old expenses. */
		expenseCategoryId: int('expense_category_id').references(() => expenseCategory.id, {
			onDelete: 'set null'
		}),
		/** The receipt or invoice number on the paper: a fiscal receipt, a supplier's invoice. */
		receiptNumber: varchar('receipt_number', { length: 60 }),
		/** The payment's own reference: a bank FT number, a Telebirr transaction ID, a cheque number. */
		reference: varchar('reference', { length: 100 }),
		/** Who paid or was paid. */
		party: varchar('party', { length: 160 }),
		/** The supplier paid, when it was one: what the supplier's balance is worked out from. */
		supplierId: int('supplier_id').references(() => supplier.id, { onDelete: 'restrict' }),
		/** The customer who paid, when it was one on the list. Optional, like the customer itself. */
		customerId: int('customer_id').references(() => customer.id, { onDelete: 'restrict' }),
		description: varchar('description', { length: 255 }),
		/**
		 * Tax withheld on this payment, on top of `amount`: kept back by us from a supplier (we pay it
		 * to the tax office), or by a customer from us (a credit against our tax). Either way it
		 * settles the account as much as the cash does.
		 */
		withheld: decimal('withheld', { precision: 14, scale: 2, mode: 'number' }).notNull().default(0),
		/** The withholding receipt: issued by us, or handed to us by the customer. */
		withholdingReceipt: varchar('withholding_receipt', { length: 60 }),
		/**
		 * The sale (or other document) this is one of several payments for — a sale paid half in cash
		 * and half by Telebirr. Optional; a single payment is linked from the document instead.
		 */
		documentId: int('document_id').references((): AnyMySqlColumn => stockDocument.id, {
			onDelete: 'set null'
		}),
		/** The till shift it was taken in, for the drawer count. Optional. */
		shiftId: int('shift_id').references((): AnyMySqlColumn => posShift.id, {
			onDelete: 'set null'
		}),
		status: mysqlEnum('status', TRANSACTION_STATUSES).notNull().default('recorded'),
		verifiedBy: varchar('verified_by', { length: 255 }).references(() => user.id, {
			onDelete: 'set null'
		}),
		verifiedAt: datetime('verified_at'),
		voidReason: varchar('void_reason', { length: 255 }),
		/**
		 * Whoever checked its receipt and found the money never arrived (Check receipts → Reject). A
		 * rejected transaction is voided — it stops counting — and `voidReason` says what was wrong.
		 */
		rejectedBy: varchar('rejected_by', { length: 255 }).references(() => user.id, {
			onDelete: 'set null'
		}),
		rejectedAt: datetime('rejected_at'),
		/**
		 * Money moved between two of the business's own methods (`purpose` transfer) is two rows,
		 * out of one and into the other, each pointing at its other half. Voiding one voids both.
		 */
		transferId: int('transfer_id').references((): AnyMySqlColumn => transactions.id, {
			onDelete: 'set null'
		}),
		/** A tax payment (`purpose` tax): what it was for, and the Ethiopian month (`2019-04`) it covers. */
		taxKind: mysqlEnum('tax_kind', TAX_KINDS),
		taxMonth: varchar('tax_month', { length: 7 }),
		/**
		 * Tax we withheld from a supplier, paid on to the tax office by this tax payment. Empty while
		 * it is still owed. Voiding the tax payment puts the withholding back on the owed list.
		 */
		remittanceId: int('remittance_id').references((): AnyMySqlColumn => transactions.id, {
			onDelete: 'set null'
		}),
		/**
		 * A staff member who paid this out of their own pocket: no method of the business moved, and
		 * the business owes it to them until it pays them back (`reimbursementId`).
		 */
		paidByUserId: varchar('paid_by_user_id', { length: 255 }).references(() => user.id, {
			onDelete: 'set null'
		}),
		/** The payment (`purpose` reimbursement) that paid the staff member back. */
		reimbursementId: int('reimbursement_id').references((): AnyMySqlColumn => transactions.id, {
			onDelete: 'set null'
		}),
		/** A commission payout (`purpose` commission): the sales person paid. */
		salesPersonId: int('sales_person_id').references((): AnyMySqlColumn => salesPerson.id, {
			onDelete: 'restrict'
		}),
		...secureFields
	},
	(table) => [
		index('transactions_org_date_idx').on(table.orgId, table.occurredOn),
		index('transactions_org_reference_idx').on(table.orgId, table.reference),
		index('transactions_supplier_idx').on(table.supplierId),
		index('transactions_customer_idx').on(table.customerId),
		index('transactions_expense_category_idx').on(table.expenseCategoryId),
		index('transactions_paid_by_idx').on(table.orgId, table.paidByUserId)
	]
);

/** A screenshot or PDF backing a transaction: the transfer confirmation, the receipt, the cheque. */
export const transactionAttachment = mysqlTable(
	'transaction_attachment',
	{
		id: int('id').autoincrement().primaryKey(),
		orgId: orgRef(),
		transactionId: int('transaction_id')
			.notNull()
			.references(() => transactions.id, { onDelete: 'cascade' }),
		/** The stored name, from the kit's `saveUploadedFile`. */
		fileName: varchar('file_name', { length: 100 }).notNull(),
		originalName: varchar('original_name', { length: 255 }),
		mimeType: varchar('mime_type', { length: 60 }),
		sizeBytes: int('size_bytes'),
		/** SHA-256 of the file as uploaded: the same screenshot sent for two payments is flagged. */
		fileHash: varchar('file_hash', { length: 64 }),
		uploadedBy: varchar('uploaded_by', { length: 255 }).references(() => user.id, {
			onDelete: 'set null'
		}),
		createdAt: timestamp('created_at').defaultNow().notNull(),
		...deletionFields
	},
	(table) => [
		index('transaction_attachment_txn_idx').on(table.transactionId),
		index('transaction_attachment_hash_idx').on(table.orgId, table.fileHash),
		uniqueIndex('transaction_attachment_file_idx').on(table.fileName)
	]
);
