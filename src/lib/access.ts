import { createAccess } from '@nahu/admin-kit/access';

/**
 * Who may open what: one rule per route prefix, first match wins, so specific prefixes go before
 * general ones. Pages under /dashboard with no rule are closed — add a rule with every new page.
 * `permission: null` means any signed-in user.
 *
 * The permission names here are also what `$lib/server/seedPermissions` seeds into the
 * `permissions` table, together with the code-only ones listed there.
 */
export const access = createAccess({
	root: '/dashboard',
	rules: [
		{ prefix: '/dashboard', permission: null, exact: true },
		// The business overview is the Reports app's front page; each figure on it is still shown
		// only to whoever may see it.
		{ prefix: '/dashboard/overview', permission: 'reports.view' },
		// An app's front page; it lists only the tasks and screens the viewer may open.
		{ prefix: '/dashboard/apps/', permission: null },
		{ prefix: '/dashboard/files/', permission: null },
		{ prefix: '/dashboard/change-password', permission: null },
		// Everyone's own notifications: each person sees only theirs.
		{ prefix: '/dashboard/notifications', permission: null },
		// Open to everyone in the business: it is where a blocked business lands. Paying and the
		// payment history need `subscription.manage`, checked on the page.
		{ prefix: '/dashboard/subscription', permission: null },
		// The help: every article, for everyone. What an article's screen needs is checked there.
		{ prefix: '/dashboard/help', permission: null },
		{ prefix: '/dashboard/admin-panel/users', permission: 'users.manage' },
		{ prefix: '/dashboard/admin-panel/roles', permission: 'roles.manage' },
		{ prefix: '/dashboard/admin-panel/business', permission: 'business.manage' },
		{ prefix: '/dashboard/admin-panel/import', permission: 'data.import' },
		{ prefix: '/dashboard/admin-panel/sms', permission: 'business.manage', feature: 'sms' },
		// What the business uses: who may change it is the business's own decision (a role).
		{ prefix: '/dashboard/admin-panel/features', permission: 'features.manage' },
		{ prefix: '/dashboard/setup', permission: 'features.manage' },
		{
			prefix: '/dashboard/admin-panel/branches',
			permission: 'settings.manage',
			feature: 'branches'
		},
		{
			prefix: '/dashboard/admin-panel/price-lists',
			permission: 'settings.manage',
			feature: 'priceLists'
		},
		{
			prefix: '/dashboard/admin-panel/warranty',
			permission: 'settings.manage',
			feature: 'warranty'
		},
		{
			prefix: '/dashboard/admin-panel/fiscal-devices',
			permission: 'settings.manage',
			feature: 'fiscal'
		},
		// Whoever records expenses keeps their categories: a new one is often made mid-entry.
		{
			prefix: '/dashboard/admin-panel/expense-categories',
			permission: 'expenses.manage',
			feature: 'expenses'
		},
		// Closing a month is the owner's call: whoever holds it may also reopen one.
		{ prefix: '/dashboard/admin-panel/books', permission: 'books.close' },
		{ prefix: '/dashboard/admin-panel', permission: 'settings.manage' },
		// An item's photo comes from the Quick store as well, by someone who adds and changes items but
		// has no right to browse the catalogue (which shows what things cost).
		{ prefix: '/dashboard/items/image', permission: 'items.manage' },
		{ prefix: '/dashboard/items/labels', permission: 'items.view', feature: 'barcodes' },
		{ prefix: '/dashboard/items', permission: 'items.view' },
		{ prefix: '/dashboard/lots', permission: 'stock.view', feature: 'lots' },
		{ prefix: '/dashboard/stock/expiry', permission: 'stock.view', feature: 'lots' },
		{ prefix: '/dashboard/stock/counts', permission: 'stock.view', feature: 'counts' },
		{ prefix: '/dashboard/stock/transfers', permission: 'stock.view', feature: 'branches' },
		{ prefix: '/dashboard/stock/low', permission: 'stock.view', feature: 'reorder' },
		{ prefix: '/dashboard/stock', permission: 'stock.view' },
		{ prefix: '/dashboard/requisitions', permission: 'requisitions.view', feature: 'requisitions' },
		{ prefix: '/dashboard/approvals', permission: 'approvals.view', feature: 'approvals' },
		{ prefix: '/dashboard/suppliers', permission: 'suppliers.view' },
		{ prefix: '/dashboard/customers/credit', permission: 'customers.view', feature: 'credit' },
		{ prefix: '/dashboard/customers', permission: 'customers.view', feature: 'customers' },
		// A sale's receipt: printed from the till, or after recording a sale without it.
		// The Quick store: a small shop's one-screen stock, prices and selling. Its own screen, so it
		// is a feature of its own; selling is the same right as recording a sale.
		{ prefix: '/dashboard/quick', permission: 'sales.record', feature: 'quick' },
		{ prefix: '/dashboard/pos/receipt', permission: 'sales.view', feature: 'sales' },
		{ prefix: '/dashboard/pos/shifts', permission: 'pos.use', feature: 'shifts' },
		{ prefix: '/dashboard/pos', permission: 'pos.use', feature: 'pos' },
		// Recording a sale is the core way to sell; the till is a feature on top of it.
		{ prefix: '/dashboard/sales/new', permission: 'sales.record', feature: 'sales' },
		// A sales person's own sales and commission: each sees only theirs.
		{ prefix: '/dashboard/my-sales', permission: null, feature: 'commissions' },
		// Sales people, promo codes, commission rates and what each person earned.
		{
			prefix: '/dashboard/commissions',
			permission: 'commissions.view',
			feature: 'commissions'
		},
		{ prefix: '/dashboard/sales/quotes', permission: 'sales.view', feature: 'quotes' },
		{ prefix: '/dashboard/sales', permission: 'sales.view', feature: 'sales' },
		{
			prefix: '/dashboard/purchasing/reorder',
			permission: 'purchasing.view',
			feature: ['purchasing', 'reorder']
		},
		{ prefix: '/dashboard/purchasing', permission: 'purchasing.view', feature: 'purchasing' },
		{ prefix: '/dashboard/reports/serials', permission: 'reports.view', feature: 'serials' },
		// Profit shows what the goods cost, which not everyone who reads reports should see.
		{ prefix: '/dashboard/reports/profit', permission: 'profit.view', feature: 'sales' },
		// Who sold the most: by the sales person credited, or whoever recorded the sale.
		{ prefix: '/dashboard/reports/sales-people', permission: 'reports.view', feature: 'sales' },
		{ prefix: '/dashboard/reports', permission: 'reports.view' },
		// Before the general rule: whoever checks receipts opens it, even without the money book.
		{
			prefix: '/dashboard/transactions/verify',
			permission: 'transactions.verify',
			feature: 'money'
		},
		{ prefix: '/dashboard/transactions', permission: 'transactions.view', feature: 'money' },
		// What each method holds: read off the money book, so it is the money book's to see.
		{ prefix: '/dashboard/balances', permission: 'transactions.view', feature: 'money' },
		// What the tax office is owed, read off the money book and the posted registers.
		{ prefix: '/dashboard/tax', permission: 'transactions.view', feature: 'money' },
		{ prefix: '/dashboard/expenses', permission: 'expenses.view', feature: 'expenses' }
	]
});

/**
 * The site admin (`/admin`): Digital Construct's own console over every business's subscription.
 * Not a permission a business can grant — `hooks.server.ts` opens it to users flagged
 * `siteAdmin` and to nobody else — so it is kept apart from the rules above, which are what
 * `seedPermissions` turns into grantable permissions.
 */
export const SITE_ADMIN = 'site.admin';
export const adminAccess = createAccess({
	root: '/admin',
	rules: [{ prefix: '/admin', permission: SITE_ADMIN }]
});
