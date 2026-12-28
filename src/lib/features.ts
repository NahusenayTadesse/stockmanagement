import type { Feature, FeatureAnswers, FeatureQuestion } from '@nahu/admin-kit/features';
import { m } from '$lib/paraglide/messages.js';

/**
 * What a business can switch on or off (Settings → Features). The core — items, stock on hand,
 * receiving, recording a sale, suppliers, reports — is always there; everything here is on top.
 *
 * A feature's screens are tied to it in `$lib/access` (the route rules' `feature`), so they close
 * and leave the menus when it is off; the parts of other screens that belong to it check
 * `kit.has(…)` in the browser and `hasFeature(locals, …)` / `orgHas(orgId, …)` on the server.
 * Turning one off deletes nothing.
 *
 * Every feature is on by default, so a business that never chose — every business from before
 * features existed — keeps the whole app. A new business chooses through the questionnaire.
 *
 * No icons here: the seed scripts import this under plain Node, which cannot load a `.svelte`
 * file. The settings screen adds them (`FEATURE_ICONS`).
 */
export const FEATURE = {
	sales: 'sales',
	commissions: 'commissions',
	customers: 'customers',
	credit: 'credit',
	priceLists: 'priceLists',
	quotes: 'quotes',
	pos: 'pos',
	shifts: 'shifts',
	barcodes: 'barcodes',
	lots: 'lots',
	serials: 'serials',
	variants: 'variants',
	kits: 'kits',
	reorder: 'reorder',
	counts: 'counts',
	branches: 'branches',
	requisitions: 'requisitions',
	purchasing: 'purchasing',
	money: 'money',
	expenses: 'expenses',
	fiscal: 'fiscal',
	approvals: 'approvals',
	sms: 'sms',
	services: 'services',
	packs: 'packs',
	warranty: 'warranty',
	itemTax: 'itemTax',
	rentals: 'rentals',
	medicines: 'medicines',
	storage: 'storage',
	weights: 'weights',
	supplies: 'supplies',
	secondName: 'secondName',
	quick: 'quick',
	wholesale: 'wholesale'
} as const;

export type FeatureId = (typeof FEATURE)[keyof typeof FEATURE];

/** A feature, its words read when drawn so they follow the viewer's language. */
function feature(
	id: FeatureId,
	group: () => string,
	title: () => string,
	description: () => string,
	hides: () => string,
	requires?: FeatureId[],
	/** Off for a business that never chose it. Every feature is on by default otherwise. */
	defaultOn = true
): Feature {
	return {
		id,
		requires,
		default: defaultOn,
		get group() {
			return group();
		},
		get title() {
			return title();
		},
		get description() {
			return description();
		},
		get hides() {
			return hides();
		}
	};
}

const selling = () => m.features_group_selling();
const stock = () => m.features_group_stock();
const buying = () => m.features_group_buying();
const money = () => m.features_group_money();
const team = () => m.features_group_team();
const items = () => m.features_group_items();

export const FEATURES: Feature[] = [
	feature(
		'sales',
		selling,
		() => m.features_sales(),
		() => m.features_sales_desc(),
		() => m.features_sales_hides()
	),
	// Off until a business asks for it: a sale screen with a sales person field nobody uses is in
	// the way, and businesses from before it existed never chose it.
	feature(
		'commissions',
		selling,
		() => m.features_commissions(),
		() => m.features_commissions_desc(),
		() => m.features_commissions_hides(),
		['sales'],
		false
	),
	feature(
		'customers',
		selling,
		() => m.features_customers(),
		() => m.features_customers_desc(),
		() => m.features_customers_hides(),
		['sales']
	),
	feature(
		'credit',
		selling,
		() => m.features_credit(),
		() => m.features_credit_desc(),
		() => m.features_credit_hides(),
		['customers']
	),
	feature(
		'priceLists',
		selling,
		() => m.features_price_lists(),
		() => m.features_price_lists_desc(),
		() => m.features_price_lists_hides(),
		['customers']
	),
	feature(
		'quotes',
		selling,
		() => m.features_quotes(),
		() => m.features_quotes_desc(),
		() => m.features_quotes_hides(),
		['sales']
	),
	feature(
		'pos',
		selling,
		() => m.features_pos(),
		() => m.features_pos_desc(),
		() => m.features_pos_hides(),
		['sales']
	),
	// Off until a business asks for it: a small shop picks it, a business with a full till has no
	// use for a second, simpler way of selling.
	feature(
		'quick',
		selling,
		() => m.features_quick(),
		() => m.features_quick_desc(),
		() => m.features_quick_hides(),
		['sales'],
		false
	),
	feature(
		'wholesale',
		selling,
		() => m.features_wholesale(),
		() => m.features_wholesale_desc(),
		() => m.features_wholesale_hides(),
		['quick'],
		false
	),
	feature(
		'shifts',
		selling,
		() => m.features_shifts(),
		() => m.features_shifts_desc(),
		() => m.features_shifts_hides(),
		['pos']
	),
	feature(
		'barcodes',
		stock,
		() => m.features_barcodes(),
		() => m.features_barcodes_desc(),
		() => m.features_barcodes_hides()
	),
	feature(
		'lots',
		stock,
		() => m.features_lots(),
		() => m.features_lots_desc(),
		() => m.features_lots_hides()
	),
	feature(
		'serials',
		stock,
		() => m.features_serials(),
		() => m.features_serials_desc(),
		() => m.features_serials_hides()
	),
	feature(
		'variants',
		stock,
		() => m.features_variants(),
		() => m.features_variants_desc(),
		() => m.features_variants_hides()
	),
	feature(
		'kits',
		stock,
		() => m.features_kits(),
		() => m.features_kits_desc(),
		() => m.features_kits_hides()
	),
	feature(
		'reorder',
		stock,
		() => m.features_reorder(),
		() => m.features_reorder_desc(),
		() => m.features_reorder_hides()
	),
	feature(
		'counts',
		stock,
		() => m.features_counts(),
		() => m.features_counts_desc(),
		() => m.features_counts_hides()
	),
	feature(
		'branches',
		stock,
		() => m.features_branches(),
		() => m.features_branches_desc(),
		() => m.features_branches_hides()
	),
	feature(
		'requisitions',
		stock,
		() => m.features_requisitions(),
		() => m.features_requisitions_desc(),
		() => m.features_requisitions_hides()
	),
	feature(
		'services',
		items,
		() => m.features_services(),
		() => m.features_services_desc(),
		() => m.features_services_hides()
	),
	feature(
		'packs',
		items,
		() => m.features_packs(),
		() => m.features_packs_desc(),
		() => m.features_packs_hides()
	),
	feature(
		'warranty',
		items,
		() => m.features_warranty(),
		() => m.features_warranty_desc(),
		() => m.features_warranty_hides()
	),
	feature(
		'itemTax',
		items,
		() => m.features_item_tax(),
		() => m.features_item_tax_desc(),
		() => m.features_item_tax_hides()
	),
	feature(
		'rentals',
		items,
		() => m.features_rentals(),
		() => m.features_rentals_desc(),
		() => m.features_rentals_hides()
	),
	feature(
		'medicines',
		items,
		() => m.features_medicines(),
		() => m.features_medicines_desc(),
		() => m.features_medicines_hides()
	),
	feature(
		'storage',
		items,
		() => m.features_storage(),
		() => m.features_storage_desc(),
		() => m.features_storage_hides()
	),
	feature(
		'weights',
		items,
		() => m.features_weights(),
		() => m.features_weights_desc(),
		() => m.features_weights_hides()
	),
	feature(
		'supplies',
		items,
		() => m.features_supplies(),
		() => m.features_supplies_desc(),
		() => m.features_supplies_hides()
	),
	feature(
		'secondName',
		items,
		() => m.features_second_name(),
		() => m.features_second_name_desc(),
		() => m.features_second_name_hides()
	),
	feature(
		'purchasing',
		buying,
		() => m.features_purchasing(),
		() => m.features_purchasing_desc(),
		() => m.features_purchasing_hides()
	),
	feature(
		'money',
		money,
		() => m.features_money(),
		() => m.features_money_desc(),
		() => m.features_money_hides()
	),
	feature(
		'expenses',
		money,
		() => m.features_expenses(),
		() => m.features_expenses_desc(),
		() => m.features_expenses_hides()
	),
	feature(
		'fiscal',
		money,
		() => m.features_fiscal(),
		() => m.features_fiscal_desc(),
		() => m.features_fiscal_hides(),
		['sales']
	),
	feature(
		'approvals',
		team,
		() => m.features_approvals(),
		() => m.features_approvals_desc(),
		() => m.features_approvals_hides()
	),
	feature(
		'sms',
		team,
		() => m.features_sms(),
		() => m.features_sms_desc(),
		() => m.features_sms_hides()
	)
];

/**
 * The kinds of business the questionnaire starts with: each fills in the answers to the other
 * questions, so most owners only check them and go on. "Something else" fills in nothing.
 */
const PRESETS = {
	simple: {
		sell: ['quick'],
		customers: [],
		goods: [],
		details: [],
		places: 'one',
		buying: 'simple',
		// Where the bank receipts kept at a sale, and what came in by each bank, are read.
		money: ['book'],
		team: []
	},
	phones: {
		sell: ['counter'],
		customers: ['named', 'credit'],
		goods: ['serials', 'barcodes', 'reorder'],
		details: ['services', 'warranty'],
		places: 'one',
		buying: 'simple',
		money: ['expenses'],
		team: []
	},
	pharmacy: {
		sell: ['counter'],
		customers: [],
		goods: ['expiry', 'barcodes', 'reorder', 'counts'],
		details: ['packs', 'tax', 'medicines', 'storage'],
		places: 'one',
		buying: 'orders',
		money: ['book', 'expenses'],
		team: []
	},
	hardware: {
		sell: ['counter', 'quotes'],
		customers: ['named', 'credit', 'prices'],
		goods: ['reorder', 'counts'],
		details: ['packs', 'weights'],
		places: 'one',
		buying: 'orders',
		money: ['book', 'expenses'],
		team: []
	},
	grocery: {
		sell: ['till'],
		customers: [],
		goods: ['expiry', 'barcodes', 'reorder', 'counts'],
		details: ['packs', 'tax', 'storage'],
		places: 'one',
		buying: 'simple',
		money: ['expenses'],
		team: []
	},
	clothing: {
		sell: ['counter'],
		customers: ['named'],
		goods: ['variants', 'barcodes'],
		details: [],
		places: 'one',
		buying: 'simple',
		money: ['expenses'],
		team: []
	},
	food: {
		sell: ['till', 'shifts'],
		customers: [],
		goods: ['expiry', 'sets', 'counts'],
		details: ['storage', 'supplies'],
		places: 'one',
		buying: 'simple',
		money: ['book', 'expenses'],
		team: []
	},
	wholesale: {
		sell: ['counter', 'quotes'],
		customers: ['named', 'credit', 'prices', 'texts'],
		goods: ['barcodes', 'reorder', 'counts'],
		details: ['packs', 'tax', 'weights'],
		places: 'several',
		buying: 'orders',
		money: ['book', 'expenses'],
		team: ['approvals']
	},
	other: {}
} satisfies Record<string, FeatureAnswers>;

type PresetId = keyof typeof PRESETS;

const PRESET_LABELS: Record<PresetId, () => string> = {
	simple: () => m.features_preset_simple(),
	phones: () => m.features_preset_phones(),
	pharmacy: () => m.features_preset_pharmacy(),
	hardware: () => m.features_preset_hardware(),
	grocery: () => m.features_preset_grocery(),
	clothing: () => m.features_preset_clothing(),
	food: () => m.features_preset_food(),
	wholesale: () => m.features_preset_wholesale(),
	other: () => m.features_preset_other()
};

/**
 * What a new item starts with, per business (Settings → Features → New items): the tracking most
 * of its items need, ticked already, and the unit most of them are counted in.
 */
export type ItemDefaults = {
	trackSerials?: boolean;
	trackExpiry?: boolean;
	baseUomId?: number;
};

/** The new-item defaults that follow from the kind of business picked in the setup questions. */
export const PRESET_ITEM_DEFAULTS: Partial<Record<PresetId, ItemDefaults>> = {
	phones: { trackSerials: true },
	pharmacy: { trackExpiry: true }
};

/** An answer, its words read when drawn. */
function option(
	value: string,
	label: () => string,
	features: FeatureId[] = [],
	hint?: () => string,
	answers?: FeatureAnswers
) {
	return {
		value,
		features,
		answers,
		get label() {
			return label();
		},
		get hint() {
			return hint?.();
		}
	};
}

/**
 * The setup questions: about the business, in its own words, never about the software. Every
 * feature is named by some answer, so one nobody asks for is suggested off.
 */
export const QUESTIONS: FeatureQuestion[] = [
	{
		// A preset: the kind of business fills in the answers below, which can still be changed.
		id: 'kind',
		get text() {
			return m.features_q_kind();
		},
		get hint() {
			return m.features_q_kind_hint();
		},
		options: (Object.keys(PRESETS) as PresetId[]).map((id) =>
			option(id, () => PRESET_LABELS[id](), [], undefined, PRESETS[id])
		)
	},
	{
		id: 'sell',
		multiple: true,
		get text() {
			return m.features_q_sell();
		},
		options: [
			option(
				'counter',
				() => m.features_q_sell_counter(),
				['sales'],
				() => m.features_q_sell_counter_hint()
			),
			option(
				'quick',
				() => m.features_q_sell_quick(),
				['quick'],
				() => m.features_q_sell_quick_hint()
			),
			option('wholesale', () => m.features_q_sell_wholesale(), ['wholesale']),
			option('till', () => m.features_q_sell_till(), ['pos', 'barcodes']),
			option('shifts', () => m.features_q_sell_shifts(), ['pos', 'shifts']),
			option('quotes', () => m.features_q_sell_quotes(), ['quotes']),
			option(
				'agents',
				() => m.features_q_sell_agents(),
				['commissions'],
				() => m.features_q_sell_agents_hint()
			),
			option('none', () => m.features_q_sell_none())
		]
	},
	{
		id: 'customers',
		multiple: true,
		get text() {
			return m.features_q_customers();
		},
		options: [
			option('named', () => m.features_q_customers_named(), ['customers']),
			option('credit', () => m.features_q_customers_credit(), ['credit']),
			option('prices', () => m.features_q_customers_prices(), ['priceLists']),
			option('texts', () => m.features_q_customers_texts(), ['customers', 'sms'])
		]
	},
	{
		id: 'goods',
		multiple: true,
		get text() {
			return m.features_q_goods();
		},
		options: [
			option(
				'expiry',
				() => m.features_q_goods_expiry(),
				['lots'],
				() => m.features_q_goods_expiry_hint()
			),
			option(
				'serials',
				() => m.features_q_goods_serials(),
				['serials'],
				() => m.features_q_goods_serials_hint()
			),
			option('barcodes', () => m.features_q_goods_barcodes(), ['barcodes']),
			option('variants', () => m.features_q_goods_variants(), ['variants']),
			option('sets', () => m.features_q_goods_sets(), ['kits']),
			option('reorder', () => m.features_q_goods_reorder(), ['reorder']),
			option('counts', () => m.features_q_goods_counts(), ['counts'])
		]
	},
	{
		id: 'details',
		multiple: true,
		get text() {
			return m.features_q_details();
		},
		get hint() {
			return m.features_q_details_hint();
		},
		options: [
			option(
				'services',
				() => m.features_q_details_services(),
				['services'],
				() => m.features_q_details_services_hint()
			),
			option('packs', () => m.features_q_details_packs(), ['packs']),
			option('warranty', () => m.features_q_details_warranty(), ['warranty']),
			option('tax', () => m.features_q_details_tax(), ['itemTax']),
			option('rentals', () => m.features_q_details_rentals(), ['rentals']),
			option('medicines', () => m.features_q_details_medicines(), ['medicines']),
			option('storage', () => m.features_q_details_storage(), ['storage']),
			option('weights', () => m.features_q_details_weights(), ['weights']),
			option(
				'supplies',
				() => m.features_q_details_supplies(),
				['supplies'],
				() => m.features_q_details_supplies_hint()
			),
			option('amharic', () => m.features_q_details_amharic(), ['secondName'])
		]
	},
	{
		id: 'places',
		get text() {
			return m.features_q_places();
		},
		options: [
			option(
				'one',
				() => m.features_q_places_one(),
				[],
				() => m.features_q_places_one_hint()
			),
			option(
				'several',
				() => m.features_q_places_several(),
				['branches'],
				() => m.features_q_places_several_hint()
			)
		]
	},
	{
		id: 'buying',
		get text() {
			return m.features_q_buying();
		},
		options: [
			option('simple', () => m.features_q_buying_simple()),
			option('orders', () => m.features_q_buying_orders(), ['purchasing'])
		]
	},
	{
		id: 'money',
		multiple: true,
		get text() {
			return m.features_q_money();
		},
		options: [
			option(
				'book',
				() => m.features_q_money_book(),
				['money'],
				() => m.features_q_money_book_hint()
			),
			option(
				'expenses',
				() => m.features_q_money_expenses(),
				['expenses'],
				() => m.features_q_money_expenses_hint()
			),
			option('fiscal', () => m.features_q_money_fiscal(), ['fiscal'])
		]
	},
	{
		id: 'team',
		multiple: true,
		get text() {
			return m.features_q_team();
		},
		get hint() {
			return m.features_q_team_hint();
		},
		options: [
			option('approvals', () => m.features_q_team_approvals(), ['approvals']),
			option('requisitions', () => m.features_q_team_requisitions(), ['requisitions'])
		]
	}
];
