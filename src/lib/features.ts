import type { Feature, FeatureQuestion } from '@nahu/admin-kit/features';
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
	counts: 'counts',
	branches: 'branches',
	requisitions: 'requisitions',
	purchasing: 'purchasing',
	money: 'money',
	fiscal: 'fiscal',
	approvals: 'approvals',
	sms: 'sms'
} as const;

export type FeatureId = (typeof FEATURE)[keyof typeof FEATURE];

/** A feature, its words read when drawn so they follow the viewer's language. */
function feature(
	id: FeatureId,
	group: () => string,
	title: () => string,
	description: () => string,
	requires?: FeatureId[]
): Feature {
	return {
		id,
		requires,
		get group() {
			return group();
		},
		get title() {
			return title();
		},
		get description() {
			return description();
		}
	};
}

const selling = () => m.features_group_selling();
const stock = () => m.features_group_stock();
const buying = () => m.features_group_buying();
const money = () => m.features_group_money();
const team = () => m.features_group_team();

export const FEATURES: Feature[] = [
	feature(
		'sales',
		selling,
		() => m.features_sales(),
		() => m.features_sales_desc()
	),
	feature(
		'customers',
		selling,
		() => m.features_customers(),
		() => m.features_customers_desc(),
		['sales']
	),
	feature(
		'credit',
		selling,
		() => m.features_credit(),
		() => m.features_credit_desc(),
		['customers']
	),
	feature(
		'priceLists',
		selling,
		() => m.features_price_lists(),
		() => m.features_price_lists_desc(),
		['customers']
	),
	feature(
		'quotes',
		selling,
		() => m.features_quotes(),
		() => m.features_quotes_desc(),
		['sales']
	),
	feature(
		'pos',
		selling,
		() => m.features_pos(),
		() => m.features_pos_desc(),
		['sales']
	),
	feature(
		'shifts',
		selling,
		() => m.features_shifts(),
		() => m.features_shifts_desc(),
		['pos']
	),
	feature(
		'barcodes',
		stock,
		() => m.features_barcodes(),
		() => m.features_barcodes_desc()
	),
	feature(
		'lots',
		stock,
		() => m.features_lots(),
		() => m.features_lots_desc()
	),
	feature(
		'serials',
		stock,
		() => m.features_serials(),
		() => m.features_serials_desc()
	),
	feature(
		'variants',
		stock,
		() => m.features_variants(),
		() => m.features_variants_desc()
	),
	feature(
		'counts',
		stock,
		() => m.features_counts(),
		() => m.features_counts_desc()
	),
	feature(
		'branches',
		stock,
		() => m.features_branches(),
		() => m.features_branches_desc()
	),
	feature(
		'requisitions',
		stock,
		() => m.features_requisitions(),
		() => m.features_requisitions_desc()
	),
	feature(
		'purchasing',
		buying,
		() => m.features_purchasing(),
		() => m.features_purchasing_desc()
	),
	feature(
		'money',
		money,
		() => m.features_money(),
		() => m.features_money_desc()
	),
	feature(
		'fiscal',
		money,
		() => m.features_fiscal(),
		() => m.features_fiscal_desc(),
		['sales']
	),
	feature(
		'approvals',
		team,
		() => m.features_approvals(),
		() => m.features_approvals_desc()
	),
	feature(
		'sms',
		team,
		() => m.features_sms(),
		() => m.features_sms_desc()
	)
];

/** An answer, its words read when drawn. */
function option(
	value: string,
	label: () => string,
	features: FeatureId[] = [],
	hint?: () => string
) {
	return {
		value,
		features,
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
			option('till', () => m.features_q_sell_till(), ['pos', 'barcodes']),
			option('shifts', () => m.features_q_sell_shifts(), ['pos', 'shifts']),
			option('quotes', () => m.features_q_sell_quotes(), ['quotes']),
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
			option('counts', () => m.features_q_goods_counts(), ['counts'])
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
