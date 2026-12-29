import Smartphone from '@lucide/svelte/icons/smartphone';
import ReceiptText from '@lucide/svelte/icons/receipt-text';
import LayoutDashboard from '@lucide/svelte/icons/layout-dashboard';
import Package from '@lucide/svelte/icons/package';
import Warehouse from '@lucide/svelte/icons/warehouse';
import CalendarClock from '@lucide/svelte/icons/calendar-clock';
import FileText from '@lucide/svelte/icons/file-text';
import Settings from '@lucide/svelte/icons/settings';
import Users from '@lucide/svelte/icons/users';
import Building2 from '@lucide/svelte/icons/building-2';
import Banknote from '@lucide/svelte/icons/banknote';
import Wallet from '@lucide/svelte/icons/wallet';
import Receipt from '@lucide/svelte/icons/receipt';
import Store from '@lucide/svelte/icons/store';
import Truck from '@lucide/svelte/icons/truck';
import ClipboardCheck from '@lucide/svelte/icons/clipboard-check';
import ShoppingCart from '@lucide/svelte/icons/shopping-cart';
import ChartColumn from '@lucide/svelte/icons/chart-column';
import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
import RefreshCw from '@lucide/svelte/icons/refresh-cw';
import Contact from '@lucide/svelte/icons/contact';
import Clock from '@lucide/svelte/icons/clock';
import ShoppingBag from '@lucide/svelte/icons/shopping-bag';
import Calculator from '@lucide/svelte/icons/calculator';
import Tags from '@lucide/svelte/icons/tags';
import Barcode from '@lucide/svelte/icons/barcode';
import Upload from '@lucide/svelte/icons/upload';
import Route from '@lucide/svelte/icons/route';
import ClipboardList from '@lucide/svelte/icons/clipboard-list';
import ShieldCheck from '@lucide/svelte/icons/shield-check';
import Snail from '@lucide/svelte/icons/snail';
import ChartPie from '@lucide/svelte/icons/chart-pie';
import PackageX from '@lucide/svelte/icons/package-x';
import PackagePlus from '@lucide/svelte/icons/package-plus';
import ChartLine from '@lucide/svelte/icons/chart-line';
import ScanSearch from '@lucide/svelte/icons/scan-search';
import MessageSquare from '@lucide/svelte/icons/message-square';
import CreditCard from '@lucide/svelte/icons/credit-card';
import LifeBuoy from '@lucide/svelte/icons/life-buoy';
import ToggleRight from '@lucide/svelte/icons/toggle-right';
import BadgeCheck from '@lucide/svelte/icons/badge-check';
import Plus from '@lucide/svelte/icons/plus';
import HandCoins from '@lucide/svelte/icons/hand-coins';
import TrendingUp from '@lucide/svelte/icons/trending-up';
import Landmark from '@lucide/svelte/icons/landmark';
import Lock from '@lucide/svelte/icons/lock';
import Percent from '@lucide/svelte/icons/percent';
import UserStar from '@lucide/svelte/icons/user-star';
import TicketPercent from '@lucide/svelte/icons/ticket-percent';
import Trophy from '@lucide/svelte/icons/trophy';
import type { Component } from 'svelte';
import { m } from '$lib/paraglide/messages.js';
import type { IconProps } from '@lucide/svelte';
import type { KitApp, NavItem } from '@nahu/admin-kit/navigation';

/** The admin panel's index cards. */
export const SETTINGS_SECTIONS: {
	title: string;
	description: string;
	icon: Component<IconProps>;
	items: NavItem[];
}[] = [
	{
		get title() {
			return m.nav_section_business();
		},
		get description() {
			return m.nav_section_business_desc();
		},
		icon: Store,
		items: [
			{
				get title() {
					return m.nav_business_profile();
				},
				url: '/dashboard/admin-panel/business',
				icon: Store
			},
			{
				get title() {
					return m.features_title();
				},
				url: '/dashboard/admin-panel/features',
				icon: ToggleRight
			},
			{
				get title() {
					return m.sales_warranty_nav();
				},
				url: '/dashboard/admin-panel/warranty',
				icon: BadgeCheck
			},
			{
				get title() {
					return m.nav_sms();
				},
				url: '/dashboard/admin-panel/sms',
				icon: MessageSquare
			},
			{
				get title() {
					return m.billing_title();
				},
				url: '/dashboard/subscription',
				icon: CreditCard
			}
		]
	},
	{
		get title() {
			return m.nav_section_places();
		},
		get description() {
			return m.nav_section_places_desc();
		},
		icon: Building2,
		items: [
			{
				get title() {
					return m.nav_branches();
				},
				url: '/dashboard/admin-panel/branches',
				icon: Building2
			},
			{
				get title() {
					return m.nav_locations();
				},
				url: '/dashboard/admin-panel/locations',
				icon: Warehouse
			}
		]
	},
	{
		get title() {
			return m.nav_section_catalogue();
		},
		get description() {
			return m.nav_section_catalogue_desc();
		},
		icon: Package,
		items: [
			{
				get title() {
					return m.nav_categories();
				},
				url: '/dashboard/admin-panel/categories',
				icon: Package
			},
			{
				get title() {
					return m.nav_units();
				},
				url: '/dashboard/admin-panel/units',
				icon: Package
			}
		]
	},
	{
		get title() {
			return m.nav_section_money();
		},
		get description() {
			return m.nav_section_money_desc();
		},
		icon: Wallet,
		items: [
			{
				get title() {
					return m.nav_payment_methods();
				},
				url: '/dashboard/admin-panel/payment-methods',
				icon: Wallet
			},
			{
				get title() {
					return m.nav_bank_accounts();
				},
				url: '/dashboard/admin-panel/bank-accounts',
				icon: Banknote
			},
			{
				get title() {
					return m.nav_expense_categories();
				},
				url: '/dashboard/admin-panel/expense-categories',
				icon: HandCoins
			},
			{
				get title() {
					return m.nav_books();
				},
				url: '/dashboard/admin-panel/books',
				icon: Lock
			},
			{
				get title() {
					return m.nav_price_lists();
				},
				url: '/dashboard/admin-panel/price-lists',
				icon: Tags
			},
			{
				get title() {
					return m.nav_fiscal_devices();
				},
				url: '/dashboard/admin-panel/fiscal-devices',
				icon: Receipt
			}
		]
	},
	{
		get title() {
			return m.nav_section_start();
		},
		get description() {
			return m.nav_section_start_desc();
		},
		icon: Upload,
		items: [
			{
				get title() {
					return m.nav_import();
				},
				url: '/dashboard/admin-panel/import',
				icon: Upload
			}
		]
	},
	{
		get title() {
			return m.nav_section_people();
		},
		get description() {
			return m.nav_section_people_desc();
		},
		icon: Users,
		items: [
			{
				get title() {
					return m.nav_users();
				},
				url: '/dashboard/admin-panel/users',
				icon: Users
			},
			{
				get title() {
					return m.nav_roles();
				},
				url: '/dashboard/admin-panel/roles',
				icon: Users
			}
		]
	}
];

/** A screen of an app. Its words are read when drawn, so they follow the viewer's language. */
function screen(
	url: string,
	icon: Component<IconProps>,
	title: () => string,
	description?: () => string
): NavItem {
	return {
		url,
		icon,
		get title() {
			return title();
		},
		get description() {
			return description?.();
		}
	};
}

/** A screen kept out of the sidebar but still the app's, its title still read when drawn. */
function hiddenScreen(item: NavItem): NavItem {
	return {
		url: item.url,
		icon: item.icon,
		hidden: true,
		get title() {
			return item.title;
		}
	};
}

/** An app, with its words read when drawn, as `screen` does. */
function app(
	config: Omit<KitApp, 'title' | 'description'> & {
		title: () => string;
		description: () => string;
	}
): KitApp {
	const { title, description, ...rest } = config;
	return {
		...rest,
		get title() {
			return title();
		},
		get description() {
			return description();
		}
	};
}

/**
 * The dashboard as apps, as Odoo has it: the home page is a tile per app, and inside an app the
 * sidebar holds only that app's screens. Every screen is in exactly one app. Each screen is shown
 * only if `access` lets the viewer in, and an app with nothing left is not shown at all.
 *
 * Apps are also the unit a business will later switch off when it has no use for one.
 */
export const APPS: KitApp[] = [
	// The Quick store is an app of its own: a small shop's seller opens the app and sells.
	app({
		id: 'quick',
		title: () => m.quick_title(),
		description: () => m.quick_nav_desc(),
		icon: Smartphone,
		color: '#0ea5e9',
		url: '/dashboard/apps/quick',
		navigation: [
			screen(
				'/dashboard/quick',
				Smartphone,
				() => m.quick_title(),
				() => m.quick_nav_desc()
			)
		]
	}),
	app({
		id: 'sales',
		title: () => m.nav_sales(),
		description: () => m.nav_app_sales_desc(),
		icon: ShoppingBag,
		color: '#16a34a',
		url: '/dashboard/apps/sales',
		navigation: [
			screen(
				'/dashboard/sales/new',
				Plus,
				() => m.sales_record_title(),
				() => m.nav_desc_record_sale()
			),
			screen(
				'/dashboard/pos',
				Calculator,
				() => m.nav_pos(),
				() => m.nav_desc_pos()
			),
			screen(
				'/dashboard/sales',
				ShoppingBag,
				() => m.nav_sales_invoices(),
				() => m.nav_desc_sales_invoices()
			),
			screen(
				'/dashboard/sales/quotes',
				FileText,
				() => m.nav_proformas(),
				() => m.nav_desc_proformas()
			),
			screen(
				'/dashboard/pos/shifts',
				Clock,
				() => m.nav_shifts(),
				() => m.nav_desc_shifts()
			),
			screen(
				'/dashboard/customers',
				Contact,
				() => m.nav_customers(),
				() => m.nav_desc_customers()
			),
			screen(
				'/dashboard/my-sales',
				Trophy,
				() => m.nav_my_sales(),
				() => m.nav_desc_my_sales()
			),
			screen(
				'/dashboard/commissions',
				HandCoins,
				() => m.nav_commission(),
				() => m.nav_desc_commission()
			),
			screen(
				'/dashboard/commissions/people',
				UserStar,
				() => m.nav_sales_people(),
				() => m.nav_desc_sales_people()
			),
			screen(
				'/dashboard/commissions/codes',
				TicketPercent,
				() => m.nav_promo_codes(),
				() => m.nav_desc_promo_codes()
			),
			screen(
				'/dashboard/commissions/rates',
				Percent,
				() => m.nav_commission_rates(),
				() => m.nav_desc_commission_rates()
			)
		]
	}),
	app({
		id: 'inventory',
		title: () => m.nav_app_inventory(),
		description: () => m.nav_app_inventory_desc(),
		icon: Package,
		color: '#2563eb',
		url: '/dashboard/apps/inventory',
		navigation: [
			screen(
				'/dashboard/items',
				Package,
				() => m.nav_items(),
				() => m.nav_desc_items()
			),
			screen(
				'/dashboard/stock',
				Warehouse,
				() => m.nav_on_hand(),
				() => m.nav_desc_on_hand()
			),
			screen(
				'/dashboard/stock/documents',
				FileText,
				() => m.nav_documents(),
				() => m.nav_desc_documents()
			),
			screen(
				'/dashboard/stock/added-at-sale',
				PackagePlus,
				() => m.nav_added_at_sale(),
				() => m.nav_desc_added_at_sale()
			),
			screen(
				'/dashboard/stock/transfers',
				Route,
				() => m.nav_transfers(),
				() => m.nav_desc_transfers()
			),
			screen(
				'/dashboard/requisitions',
				ClipboardList,
				() => m.nav_requisitions(),
				() => m.nav_desc_requisitions()
			),
			screen(
				'/dashboard/stock/counts',
				ClipboardCheck,
				() => m.nav_counts(),
				() => m.nav_desc_counts()
			),
			screen(
				'/dashboard/stock/expiry',
				TriangleAlert,
				() => m.nav_expiry(),
				() => m.nav_desc_expiry()
			),
			screen(
				'/dashboard/lots',
				CalendarClock,
				() => m.nav_lots(),
				() => m.nav_desc_lots()
			),
			screen(
				'/dashboard/items/labels',
				Barcode,
				() => m.nav_labels(),
				() => m.nav_desc_labels()
			)
		]
	}),
	app({
		id: 'purchasing',
		title: () => m.nav_purchasing(),
		description: () => m.nav_app_purchasing_desc(),
		icon: Truck,
		color: '#ea580c',
		url: '/dashboard/apps/purchasing',
		navigation: [
			screen(
				'/dashboard/purchasing',
				ShoppingCart,
				() => m.nav_purchase_orders(),
				() => m.nav_desc_purchase_orders()
			),
			screen(
				'/dashboard/purchasing/reorder',
				RefreshCw,
				() => m.nav_reorder(),
				() => m.nav_desc_reorder()
			),
			screen(
				'/dashboard/suppliers',
				Truck,
				() => m.nav_suppliers(),
				() => m.nav_desc_suppliers()
			)
		]
	}),
	app({
		id: 'money',
		title: () => m.nav_section_money(),
		description: () => m.nav_app_money_desc(),
		icon: Wallet,
		color: '#0d9488',
		url: '/dashboard/apps/money',
		navigation: [
			screen(
				'/dashboard/expenses',
				HandCoins,
				() => m.nav_expenses(),
				() => m.nav_desc_expenses()
			),
			screen(
				'/dashboard/reports/profit',
				TrendingUp,
				() => m.nav_profit(),
				() => m.nav_desc_profit()
			),
			screen(
				'/dashboard/balances',
				Landmark,
				() => m.nav_balances(),
				() => m.nav_desc_balances()
			),
			screen(
				'/dashboard/expenses/owed',
				HandCoins,
				() => m.nav_owed_staff(),
				() => m.nav_desc_owed_staff()
			),
			screen(
				'/dashboard/tax',
				Percent,
				() => m.nav_tax(),
				() => m.nav_desc_tax()
			),
			screen(
				'/dashboard/transactions',
				Banknote,
				() => m.nav_transactions(),
				() => m.nav_desc_transactions()
			),
			screen(
				'/dashboard/transactions/verify',
				ReceiptText,
				() => m.nav_check_receipts(),
				() => m.nav_desc_check_receipts()
			),
			screen(
				'/dashboard/customers/credit',
				Clock,
				() => m.nav_credit(),
				() => m.nav_desc_credit()
			)
		]
	}),
	app({
		id: 'approvals',
		title: () => m.nav_approvals(),
		description: () => m.nav_app_approvals_desc(),
		icon: ShieldCheck,
		color: '#dc2626',
		navigation: [screen('/dashboard/approvals', ShieldCheck, () => m.nav_approvals())]
	}),
	app({
		id: 'reports',
		title: () => m.nav_reports(),
		description: () => m.nav_app_reports_desc(),
		icon: ChartColumn,
		color: '#7c3aed',
		navigation: [
			screen('/dashboard/overview', LayoutDashboard, () => m.nav_business_overview()),
			screen('/dashboard/reports/profit', TrendingUp, () => m.nav_profit()),
			screen('/dashboard/reports/sales-people', Trophy, () => m.nav_top_sellers()),
			screen('/dashboard/reports', ChartColumn, () => m.nav_reports_overview()),
			screen('/dashboard/reports/slow-moving', Snail, () => m.nav_slow_moving()),
			screen('/dashboard/reports/abc', ChartPie, () => m.nav_abc()),
			screen('/dashboard/reports/stock-outs', PackageX, () => m.nav_stock_outs()),
			screen('/dashboard/reports/trend', ChartLine, () => m.nav_trend()),
			screen('/dashboard/reports/serials', ScanSearch, () => m.nav_serials())
		]
	}),
	app({
		id: 'settings',
		title: () => m.nav_app_settings(),
		description: () => m.nav_app_settings_desc(),
		icon: Settings,
		color: '#475569',
		url: '/dashboard/admin-panel',
		navigation: SETTINGS_SECTIONS.map((section) => ({
			get title() {
				return section.title;
			},
			url: section.items[0].url,
			icon: section.icon,
			// Subscription is open to everyone and in the account menu: listed here, it put a
			// Settings tile on every cashier's launcher. Still found by search.
			items: section.items.map((item) =>
				item.url === '/dashboard/subscription' ? hiddenScreen(item) : item
			)
		}))
	}),
	app({
		id: 'help',
		title: () => m.nav_help(),
		description: () => m.nav_app_help_desc(),
		icon: LifeBuoy,
		color: '#0891b2',
		navigation: [screen('/dashboard/help', LifeBuoy, () => m.nav_help())]
	})
];

/**
 * Every app as one group of its screens: for the breadcrumbs, which read "Sales / Proformas".
 * Built from `APPS`, so there is one list of screens to keep.
 */
export const NAVIGATION: NavItem[] = APPS.map((entry) => ({
	get title() {
		return entry.title;
	},
	url: entry.url ?? entry.navigation[0].url,
	icon: entry.icon,
	items: entry.navigation.flatMap((item) => item.items ?? [item])
}));

/** The site admin's menu (`/admin`): Digital Construct's view over every business. */
export const ADMIN_NAVIGATION: NavItem[] = [
	{
		get title() {
			return m.platform_nav_overview();
		},
		url: '/admin',
		icon: LayoutDashboard
	},
	{
		get title() {
			return m.platform_nav_businesses();
		},
		url: '/admin/businesses',
		icon: Building2
	},
	{
		get title() {
			return m.platform_nav_payments();
		},
		url: '/admin/payments',
		icon: Banknote
	},
	{
		get title() {
			return m.platform_nav_packages();
		},
		url: '/admin/packages',
		icon: Package
	},
	{
		get title() {
			return m.platform_nav_bank_accounts();
		},
		url: '/admin/bank-accounts',
		icon: Wallet
	},
	{
		get title() {
			return m.platform_nav_messages();
		},
		url: '/admin/messages',
		icon: MessageSquare
	}
];

/** Where the site admin's records live. */
export const ADMIN_ENTITIES: Record<string, string> = {
	business: '/admin/businesses'
};

/** Where each kind of record's page lives, so table cells can link to it. */
export const ENTITIES: Record<string, string> = {
	user: '/dashboard/admin-panel/users',
	role: '/dashboard/admin-panel/roles',
	item: '/dashboard/items',
	document: '/dashboard/stock/documents',
	transaction: '/dashboard/transactions',
	method: '/dashboard/balances',
	supplier: '/dashboard/suppliers',
	customer: '/dashboard/customers',
	quote: '/dashboard/sales/quotes',
	sale: '/dashboard/sales',
	shift: '/dashboard/pos/shifts',
	purchaseOrder: '/dashboard/purchasing',
	count: '/dashboard/stock/counts',
	requisition: '/dashboard/requisitions',
	salesPerson: '/dashboard/commissions/people'
};
