/**
 * Jebena Hills Coffee: a coffee brand that sells packed coffee — bags, café sacks, drip boxes and
 * gift sets — and nothing loose. Its sister company roasts and packs at Kality and sells it the
 * finished bags; Jebena Hills keeps them in the Kality warehouse and sells them three ways:
 *
 *   - retail at its own coffee shop at Bole, a bag at a time (and a bundle of six now and then);
 *   - wholesale in Addis by cartons, to hotels, cafés, supermarkets, offices and a distributor;
 *   - from a depot in Hawassa, to the south's traders, a lakeside resort and small shops.
 *
 * Shows: every bag tracked by batch and best-before date (first-expiry-first-out); bags, bundles
 * of 6 and cartons of 24/12/6 on one item; four price tiers (retail, cafés and hotels, shops,
 * distributors); the weekly delivery from the roastery; restocking the shop and trucking to
 * Hawassa (one carton short on the way); sales people, agents and a referring customer with
 * promo codes, commission that differs by product, category and person, a rate that changed,
 * bonuses and payouts; a batch quarantined and sent back, an expired batch written off; returns;
 * credit customers who withhold tax; a count; requisitions for tastings; private-label packing.
 *
 * Every account gets its own password, made up when the business is built and handed back in
 * `coffeeAccounts`, for the seed to write to a local file.
 */
import { and, eq, gt, gte, isNull, lt, or, sql } from 'drizzle-orm';
import { expenseCategory, lot, organization, stockBalance } from '$lib/server/db/schema';
import {
	addBranch,
	addCategories,
	addCustomers,
	addItems,
	addLocations,
	addPriceList,
	addSalesTeam,
	addSuppliers,
	addUnits,
	addUser,
	assignPriceList,
	createBusiness,
	day,
	document,
	makePassword,
	money,
	payCommissionSeed,
	proforma,
	purchaseOrderSeed,
	receiveOrder,
	recordSale,
	reorderRules,
	requisitionSeed,
	returnGoods,
	seeded,
	setLotStatus,
	stockTake,
	tillShift,
	type Business,
	type ItemSpec,
	type LineSpec,
	type TillSale
} from './helpers';
import type { Tx } from '$lib/server/stock/post';

export const COFFEE = 'Jebena Hills Coffee';
export const COFFEE_OWNER = 'mekdes@jebenahills.example.com';

/** Who can sign in, filled in when the business is built. */
export const coffeeAccounts: {
	name: string;
	email: string;
	role: string;
	branch: string;
	title: string;
	password: string;
}[] = [];

/** Packed coffee keeps about ten months from the day it is packed. */
const SHELF_LIFE = 300;
const dated = { trackLots: true, trackExpiry: true } as const;

/** A valid EAN-13 from twelve digits (the 2… range is for a business's own codes). */
function ean(twelve: string) {
	const sum = [...twelve].reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0);
	return twelve + ((10 - (sum % 10)) % 10);
}

const ITEMS: ItemSpec[] = [
	// ── House blends ────────────────────────────────────────────────────────────────────────
	{
		sku: 'SIG-250G',
		name: 'Jebena Hills House Blend, 250 g, ground',
		nameAm: 'ጀበና ሂልስ የቤት ቅይጥ ቡና፣ 250 ግ፣ የተፈጨ',
		category: 'House blends',
		unit: 'Bag',
		packs: [
			['Bundle', 6],
			['Carton', 24]
		],
		price: 420,
		reorder: 96,
		barcodes: [ean('200100000250')],
		description:
			'Medium roast, fine grind for jebena and moka pot. Best before 10 months from packing.',
		flags: dated
	},
	{
		sku: 'SIG-250W',
		name: 'Jebena Hills House Blend, 250 g, whole bean',
		nameAm: 'ጀበና ሂልስ የቤት ቅይጥ ቡና፣ 250 ግ፣ ያልተፈጨ',
		category: 'House blends',
		unit: 'Bag',
		packs: [
			['Bundle', 6],
			['Carton', 24]
		],
		price: 420,
		reorder: 48,
		variantOf: 'SIG-250G',
		variant: 'Whole bean',
		barcodes: [ean('200100000251')],
		flags: dated
	},
	{
		sku: 'SIG-500G',
		name: 'Jebena Hills House Blend, 500 g, ground',
		nameAm: 'ጀበና ሂልስ የቤት ቅይጥ ቡና፣ 500 ግ',
		category: 'House blends',
		unit: 'Bag',
		packs: [['Carton', 12]],
		price: 800,
		reorder: 48,
		barcodes: [ean('200100000500')],
		flags: dated
	},
	{
		sku: 'SIG-1KG',
		name: 'Jebena Hills House Blend, 1 kg, ground',
		nameAm: 'ጀበና ሂልስ የቤት ቅይጥ ቡና፣ 1 ኪሎ',
		category: 'House blends',
		unit: 'Bag',
		packs: [['Carton', 6]],
		price: 1_520,
		reorder: 24,
		barcodes: [ean('200100001000')],
		flags: dated
	},

	// ── Single origin ───────────────────────────────────────────────────────────────────────
	{
		sku: 'YIR-250W',
		name: 'Yirgacheffe washed, 250 g, whole bean',
		nameAm: 'ይርጋጨፌ ቡና፣ 250 ግ፣ ያልተፈጨ',
		category: 'Single origin',
		unit: 'Bag',
		packs: [
			['Bundle', 6],
			['Carton', 24]
		],
		price: 560,
		reorder: 48,
		barcodes: [ean('200200000250')],
		description: 'Floral and citrus; light roast.',
		flags: dated
	},
	{
		sku: 'YIR-250G',
		name: 'Yirgacheffe washed, 250 g, ground',
		nameAm: 'ይርጋጨፌ ቡና፣ 250 ግ፣ የተፈጨ',
		category: 'Single origin',
		unit: 'Bag',
		packs: [
			['Bundle', 6],
			['Carton', 24]
		],
		price: 560,
		reorder: 24,
		variantOf: 'YIR-250W',
		variant: 'Ground',
		barcodes: [ean('200200000251')],
		flags: dated
	},
	{
		sku: 'YIR-500W',
		name: 'Yirgacheffe washed, 500 g, whole bean',
		nameAm: 'ይርጋጨፌ ቡና፣ 500 ግ',
		category: 'Single origin',
		unit: 'Bag',
		packs: [['Carton', 12]],
		price: 1_080,
		reorder: 24,
		flags: dated
	},
	{
		sku: 'YIR-1KG',
		name: 'Yirgacheffe washed, 1 kg, whole bean',
		nameAm: 'ይርጋጨፌ ቡና፣ 1 ኪሎ',
		category: 'Single origin',
		unit: 'Bag',
		packs: [['Carton', 6]],
		price: 2_050,
		reorder: 12,
		flags: dated
	},
	{
		sku: 'SID-250G',
		name: 'Sidama, 250 g, ground',
		nameAm: 'ሲዳማ ቡና፣ 250 ግ',
		category: 'Single origin',
		unit: 'Bag',
		packs: [
			['Bundle', 6],
			['Carton', 24]
		],
		price: 480,
		reorder: 48,
		barcodes: [ean('200300000250')],
		flags: dated
	},
	{
		sku: 'SID-500G',
		name: 'Sidama, 500 g, ground',
		nameAm: 'ሲዳማ ቡና፣ 500 ግ',
		category: 'Single origin',
		unit: 'Bag',
		packs: [['Carton', 12]],
		price: 920,
		reorder: 24,
		flags: dated
	},
	{
		sku: 'GUJ-250W',
		name: 'Guji natural, 250 g, whole bean',
		nameAm: 'ጉጂ ቡና፣ 250 ግ',
		category: 'Single origin',
		unit: 'Bag',
		packs: [['Carton', 24]],
		price: 600,
		reorder: 48,
		description: 'Packed for us by the Hambela union, under our label.',
		flags: dated
	},
	{
		sku: 'GUJ-1KG',
		name: 'Guji natural, 1 kg, whole bean',
		nameAm: 'ጉጂ ቡና፣ 1 ኪሎ',
		category: 'Single origin',
		unit: 'Bag',
		packs: [['Carton', 6]],
		price: 2_250,
		reorder: 12,
		flags: dated
	},
	{
		sku: 'HAR-250G',
		name: 'Harar longberry, 250 g, ground',
		nameAm: 'ሐረር ቡና፣ 250 ግ',
		category: 'Single origin',
		unit: 'Bag',
		packs: [['Carton', 24]],
		price: 520,
		reorder: 48,
		flags: dated
	},
	{
		sku: 'HAR-500G',
		name: 'Harar longberry, 500 g, ground',
		nameAm: 'ሐረር ቡና፣ 500 ግ',
		category: 'Single origin',
		unit: 'Bag',
		packs: [['Carton', 12]],
		price: 990,
		reorder: 24,
		flags: dated
	},
	{
		sku: 'LIM-500G',
		name: 'Limu, 500 g, ground',
		nameAm: 'ሊሙ ቡና፣ 500 ግ',
		category: 'Single origin',
		unit: 'Bag',
		packs: [['Carton', 12]],
		price: 860,
		reorder: 24,
		flags: dated
	},
	{
		sku: 'LIM-1KG',
		name: 'Limu, 1 kg, ground',
		nameAm: 'ሊሙ ቡና፣ 1 ኪሎ',
		category: 'Single origin',
		unit: 'Bag',
		packs: [['Carton', 6]],
		price: 1_650,
		reorder: 12,
		flags: dated
	},

	// ── For cafés and hotels ────────────────────────────────────────────────────────────────
	{
		sku: 'ESP-1KG',
		name: 'Espresso blend, 1 kg, whole bean',
		nameAm: 'ኤስፕሬሶ ቅይጥ፣ 1 ኪሎ',
		category: 'Espresso & café',
		unit: 'Bag',
		packs: [['Carton', 6]],
		price: 1_750,
		reorder: 24,
		description: 'Dark roast for espresso machines; one-way valve bag.',
		flags: dated
	},
	{
		sku: 'ESP-5KG',
		name: 'Espresso blend, 5 kg café sack, whole bean',
		nameAm: 'ኤስፕሬሶ ቅይጥ፣ 5 ኪሎ ጆንያ',
		category: 'Espresso & café',
		unit: 'Sack',
		price: 8_250,
		reorder: 8,
		flags: dated
	},
	{
		sku: 'SIG-5KG',
		name: 'House Blend, 5 kg hotel sack, ground',
		nameAm: 'የቤት ቅይጥ፣ 5 ኪሎ ጆንያ',
		category: 'Espresso & café',
		unit: 'Sack',
		price: 7_300,
		reorder: 8,
		flags: dated
	},

	// ── Drip bags ───────────────────────────────────────────────────────────────────────────
	{
		sku: 'DRP-YIR10',
		name: 'Yirgacheffe drip bags, box of 10',
		nameAm: 'ይርጋጨፌ ድሪፕ ቡና፣ 10 የያዘ',
		category: 'Drip bags',
		unit: 'Box',
		packs: [['Carton', 20]],
		price: 450,
		reorder: 40,
		barcodes: [ean('200400000010')],
		flags: dated
	},
	{
		sku: 'DRP-SIG10',
		name: 'House Blend drip bags, box of 10',
		nameAm: 'የቤት ቅይጥ ድሪፕ ቡና፣ 10 የያዘ',
		category: 'Drip bags',
		unit: 'Box',
		packs: [['Carton', 20]],
		price: 380,
		reorder: 40,
		barcodes: [ean('200400000011')],
		flags: dated
	},

	// ── Gift sets: one line at the till, the bags inside leave the shelf ────────────────────
	{
		sku: 'GFT-TRIO',
		name: 'Origins trio gift box: Yirgacheffe, Sidama, Harar (3 × 250 g)',
		nameAm: 'የሶስት ምንጭ የስጦታ ሳጥን',
		category: 'Gift sets',
		unit: 'Box',
		price: 1_650,
		kit: [
			['YIR-250W', 1],
			['SID-250G', 1],
			['HAR-250G', 1]
		],
		flags: { purchasable: false }
	},
	{
		sku: 'GFT-HOL',
		name: 'Holiday gift box: House Blend 500 g, Yirgacheffe 250 g, drip bags',
		nameAm: 'የበዓል የስጦታ ሳጥን',
		category: 'Gift sets',
		unit: 'Box',
		price: 1_950,
		kit: [
			['SIG-500G', 1],
			['YIR-250W', 1],
			['DRP-YIR10', 1]
		],
		flags: { purchasable: false }
	},

	// ── Services: charged, nothing leaves the shelf ─────────────────────────────────────────
	{
		sku: 'SRV-DEL',
		name: 'Delivery within Addis Ababa',
		nameAm: 'በአዲስ አበባ ውስጥ ማድረስ',
		category: 'Services',
		unit: 'Piece',
		price: 300,
		flags: { stockTracked: false, purchasable: false }
	},
	{
		sku: 'SRV-LABEL',
		name: 'Private-label sleeve, per bag (customer’s name and logo)',
		nameAm: 'የደንበኛ ስም ያለው መለያ፣ በከረጢት',
		category: 'Services',
		unit: 'Piece',
		price: 35,
		flags: { stockTracked: false, purchasable: false }
	}
];

const ROASTERY = 'Jebena Hills Roasting & Packing PLC';
const HAMBELA = 'Hambela Highland Coffee Farmers Union';
const HARAR = 'Harar Gey Roasters PLC';
const WONDO = 'Wondo Genet Drip Coffee Manufacturing';

/** Where each bag normally comes from. Gift sets and services have none. */
const MAIN_SUPPLIER: Record<string, string | undefined> = {
	'GUJ-250W': HAMBELA,
	'GUJ-1KG': HAMBELA,
	'HAR-250G': HARAR,
	'HAR-500G': HARAR,
	'DRP-YIR10': WONDO,
	'DRP-SIG10': WONDO
};
const supplierOf = (sku: string) =>
	MAIN_SUPPLIER[sku] ??
	(ITEMS.find((i) => i.sku === sku)?.kit || sku.startsWith('SRV') ? undefined : ROASTERY);

/** What the roastery charges a bag (or sack, or box), before VAT. */
const COST: Record<string, number> = {
	'SIG-250G': 225,
	'SIG-250W': 225,
	'SIG-500G': 430,
	'SIG-1KG': 835,
	'YIR-250W': 300,
	'YIR-250G': 300,
	'YIR-500W': 570,
	'YIR-1KG': 1_100,
	'SID-250G': 255,
	'SID-500G': 495,
	'LIM-500G': 460,
	'LIM-1KG': 880,
	'ESP-1KG': 925,
	'ESP-5KG': 4_400,
	'SIG-5KG': 3_870,
	'GUJ-250W': 325,
	'GUJ-1KG': 1_230,
	'HAR-250G': 290,
	'HAR-500G': 545,
	'DRP-YIR10': 240,
	'DRP-SIG10': 195
};
const ROASTERY_SKUS = Object.keys(COST).filter((s) => supplierOf(s) === ROASTERY);

/** Batch prefixes on the bags: the roastery's lot is its prefix and the packing date. */
const LOT_PREFIX: Record<string, string> = {
	[ROASTERY]: 'JH',
	[HAMBELA]: 'HHU',
	[HARAR]: 'HGR',
	[WONDO]: 'WGD'
};

const WAREHOUSE = 'Kality Warehouse';
const BOLE_STORE = 'Bole Shop Store';
const BOLE = 'Bole Shop Floor';
const HAWASSA = 'Hawassa Depot';

/** What the warehouse keeps after each weekly roastery delivery, in bags. */
const WAREHOUSE_LEVEL: Record<string, number> = {
	'SIG-250G': 600,
	'SIG-250W': 192,
	'SIG-500G': 264,
	'SIG-1KG': 120,
	'YIR-250W': 360,
	'YIR-250G': 144,
	'YIR-500W': 96,
	'YIR-1KG': 48,
	'SID-250G': 288,
	'SID-500G': 108,
	'LIM-500G': 96,
	'LIM-1KG': 48,
	'ESP-1KG': 132,
	'ESP-5KG': 30,
	'SIG-5KG': 30
};
/** What the shop's back store and its floor keep; topped up from the warehouse and the store. */
const BOLE_STORE_LEVEL: Record<string, number> = {
	'SIG-250G': 96,
	'SIG-250W': 48,
	'SIG-500G': 48,
	'SIG-1KG': 24,
	'YIR-250W': 72,
	'YIR-250G': 48,
	'YIR-500W': 24,
	'YIR-1KG': 12,
	'SID-250G': 48,
	'SID-500G': 24,
	'GUJ-250W': 48,
	'GUJ-1KG': 12,
	'HAR-250G': 48,
	'HAR-500G': 12,
	'LIM-500G': 24,
	'ESP-1KG': 18,
	'DRP-YIR10': 40,
	'DRP-SIG10': 40
};
const BOLE_SHELF: Record<string, number> = Object.fromEntries(
	Object.entries(BOLE_STORE_LEVEL).map(([sku, n]) => [sku, Math.max(6, Math.round(n / 3))])
);
const HAWASSA_LEVEL: Record<string, number> = {
	'SIG-250G': 192,
	'SIG-500G': 96,
	'SIG-1KG': 48,
	'YIR-250W': 72,
	'SID-250G': 144,
	'SID-500G': 72,
	'LIM-500G': 48,
	'LIM-1KG': 36,
	'ESP-1KG': 36,
	'SIG-5KG': 6,
	'DRP-SIG10': 40
};

/** How often each is picked up at the shop counter. */
const RETAIL_WEIGHT: Record<string, number> = {
	'SIG-250G': 10,
	'SIG-250W': 4,
	'SIG-500G': 6,
	'SIG-1KG': 3,
	'YIR-250W': 6,
	'YIR-250G': 4,
	'YIR-500W': 2,
	'YIR-1KG': 1,
	'SID-250G': 5,
	'SID-500G': 2,
	'GUJ-250W': 3,
	'GUJ-1KG': 1,
	'HAR-250G': 4,
	'HAR-500G': 1,
	'LIM-500G': 2,
	'ESP-1KG': 2,
	'DRP-YIR10': 4,
	'DRP-SIG10': 4,
	'GFT-TRIO': 1,
	'GFT-HOL': 1
};

const PACK = new Map(
	ITEMS.flatMap((i) => (i.packs ?? []).map(([unit, n]) => [`${i.sku}:${unit}`, n] as const))
);
const factor = (sku: string, unit?: string) => (unit ? (PACK.get(`${sku}:${unit}`) ?? 1) : 1);
const KITS = new Map(ITEMS.filter((i) => i.kit).map((i) => [i.sku, i.kit!]));
const UNSTOCKED = new Set(ITEMS.filter((i) => i.flags?.stockTracked === false).map((i) => i.sku));

export async function seedCoffee(tx: Tx): Promise<Business> {
	coffeeAccounts.length = 0;

	const biz = await createBusiness(tx, {
		name: COFFEE,
		tin: '0091457720',
		phone: '+251 911 640 210',
		address: 'Kality, Akaki Kality sub-city, Addis Ababa',
		main: {
			name: 'Kality Warehouse',
			code: 'KAL',
			address: 'Kality industrial zone, next to the roastery, Addis Ababa',
			phone: '+251 911 640 210',
			store: WAREHOUSE
		},
		// VAT-registered and a withholding agent; values stock first-in-first-out; holds stock for
		// accepted proformas; the shop may give up to 5% off. Sells packed coffee only: every bag
		// by batch and best-before date, no serial numbers, warranties or rentals.
		settings: {
			vatRegistered: true,
			withholdingAgent: true,
			costingMethod: 'fifo',
			reserveStock: true,
			maxDiscountPercent: 5,
			features: {
				commissions: true,
				serials: false,
				warranty: false,
				rentals: false,
				medicines: false,
				storage: false,
				weights: false,
				itemTax: false,
				supplies: false,
				fiscal: false
			},
			itemDefaults: { trackExpiry: true }
		}
	});
	await addBranch(tx, biz, {
		name: 'Bole Coffee Shop',
		code: 'BOL',
		address: 'Bole Atlas, next to Getu Commercial, Addis Ababa',
		phone: '+251 911 640 233'
	});
	await addBranch(tx, biz, {
		name: 'Hawassa Depot',
		code: 'HAW',
		address: 'Hawassa, Piassa, behind the Commercial Bank',
		phone: '+251 916 820 114'
	});
	await addLocations(tx, biz, [
		{ branch: 'BOL', name: BOLE_STORE, kind: 'storage' },
		{ branch: 'BOL', name: BOLE, kind: 'sales' },
		{ branch: 'HAW', name: HAWASSA, kind: 'storage' }
	]);
	await addUnits(tx, biz, [
		{ name: 'Bag', symbol: 'bag' },
		{ name: 'Bundle', symbol: 'bdl' }
	]);
	// New items start as bags with a best-before date.
	await tx
		.update(organization)
		.set({ itemDefaults: { trackExpiry: true, baseUomId: biz.units.get('Bag') } })
		.where(eq(organization.id, biz.orgId));
	await addCategories(tx, biz, [
		{ name: 'House blends', nameAm: 'የቤት ቅይጥ', warn: 60 },
		{ name: 'Single origin', nameAm: 'ነጠላ ምንጭ ቡና', warn: 60 },
		{ name: 'Espresso & café', nameAm: 'ኤስፕሬሶ እና ካፌ', warn: 60 },
		{ name: 'Drip bags', nameAm: 'ድሪፕ ቡና', warn: 60 },
		{ name: 'Gift sets', nameAm: 'የስጦታ ጥቅሎች' },
		{ name: 'Services', nameAm: 'አገልግሎቶች' }
	]);
	await tx.insert(expenseCategory).values([
		{ orgId: biz.orgId, name: 'Packaging & labels', nameAm: 'ማሸጊያ እና መለያ' },
		{ orgId: biz.orgId, name: 'Fuel & vehicles', nameAm: 'ነዳጅ እና ተሽከርካሪ' }
	]);

	// ── People ──────────────────────────────────────────────────────────────────────────────
	const staff: {
		key: string;
		name: string;
		email: string;
		role: string;
		branch: string;
		only?: string[];
		title: string;
	}[] = [
		{
			key: 'owner',
			name: 'Mekdes Haile',
			email: COFFEE_OWNER,
			role: 'Owner',
			branch: 'KAL',
			title: 'Owner: everything, all three sites'
		},
		{
			key: 'manager',
			name: 'Yared Tesfaye',
			email: 'yared@jebenahills.example.com',
			role: 'Manager',
			branch: 'KAL',
			title: 'Sales & operations manager: prices, credit, buying, approvals, commission'
		},
		{
			key: 'store',
			name: 'Kebede Lemma',
			email: 'kebede@jebenahills.example.com',
			role: 'Storekeeper',
			branch: 'KAL',
			title: 'Warehouse keeper: receives from the roastery, sends to the shop and Hawassa'
		},
		{
			key: 'hawstore',
			name: 'Tsehay Dukale',
			email: 'tsehay@jebenahills.example.com',
			role: 'Storekeeper',
			branch: 'HAW',
			only: ['HAW'],
			title: 'Hawassa depot keeper: receives the truck, counts the depot'
		},
		{
			key: 'cashier',
			name: 'Hanna Getachew',
			email: 'hanna@jebenahills.example.com',
			role: 'Cashier',
			branch: 'BOL',
			only: ['BOL'],
			title: 'Bole shop: the till and the shop floor'
		},
		{
			key: 'rep',
			name: 'Biruk Asfaw',
			email: 'biruk@jebenahills.example.com',
			role: 'Cashier',
			branch: 'KAL',
			only: ['KAL'],
			title: 'Sales rep, Addis: hotels, cafés, supermarkets and the Adama distributor'
		},
		{
			key: 'hawrep',
			name: 'Liya Mohammed',
			email: 'liya@jebenahills.example.com',
			role: 'Cashier',
			branch: 'HAW',
			only: ['HAW'],
			title: 'Sales rep, Hawassa: traders, the resort and small shops in the south'
		},
		{
			key: 'clerk',
			name: 'Sara Yohannes',
			email: 'sara@jebenahills.example.com',
			role: 'Clerk',
			branch: 'KAL',
			title: 'Accounts clerk: orders, payments, customer statements'
		},
		{
			key: 'marketing',
			name: 'Meron Alemu',
			email: 'meron@jebenahills.example.com',
			role: 'Department',
			branch: 'KAL',
			title: 'Marketing: asks the warehouse for tasting and sample bags'
		},
		{
			key: 'viewer',
			name: 'Ermias Bekele',
			email: 'ermias@jebenahills.example.com',
			role: 'Viewer',
			branch: 'KAL',
			title: 'Accountant: reads everything, changes nothing'
		}
	];
	const branchName: Record<string, string> = {
		KAL: 'Kality Warehouse',
		BOL: 'Bole Coffee Shop',
		HAW: 'Hawassa Depot'
	};
	for (const s of staff) {
		const password = makePassword();
		await addUser(tx, biz, { ...s, password });
		coffeeAccounts.push({
			name: s.name,
			email: s.email,
			role: s.role,
			branch: s.only ? branchName[s.only[0]] : 'All sites',
			title: s.title,
			password
		});
	}

	await addSuppliers(
		tx,
		biz,
		[
			{
				name: ROASTERY,
				phone: '+251 11 439 2210',
				email: 'dispatch@jebenahillsroasting.example.com',
				address: 'Kality industrial zone, Addis Ababa',
				tin: '0091457731',
				contactPerson: 'Ato Getnet (production)',
				vatRegistered: true,
				leadTimeDays: 3
			},
			{
				name: HAMBELA,
				phone: '+251 46 335 1082',
				email: 'sales@hambelaunion.example.com',
				address: 'Hambela Wamena, West Guji',
				tin: '0067120934',
				contactPerson: 'Ato Dula',
				leadTimeDays: 7
			},
			{
				name: HARAR,
				phone: '+251 25 666 0471',
				email: 'orders@harargey.example.com',
				address: 'Jugol, Harar',
				tin: '0078015526',
				contactPerson: 'W/ro Fozia',
				vatRegistered: true,
				leadTimeDays: 5
			},
			{
				name: WONDO,
				phone: '+251 46 220 3364',
				address: 'Wondo Genet, Sidama',
				contactPerson: 'Ato Tamrat',
				leadTimeDays: 10
			}
		],
		biz.users.get('owner')!
	);

	const SHEGER = 'Entoto View Hotel';
	const MESOB = 'Mesob Café, Kazanchis';
	const LOMI = 'Lomi Supermarket, CMC';
	const BISRAT = 'Bisrat Mini Market, Piassa';
	const ADAMA = 'Adama Fresh Distributors';
	const HORIZON = 'Horizon Tech Park offices';
	const SODO = 'Wolaita Sodo Traders';
	const RESORT = 'Lakeside Resort, Hawassa';
	const SELAM = 'Selam Habte';
	const HAMPERS = 'Ethio Gift Hampers';
	await addCustomers(
		tx,
		biz,
		[
			{
				name: SHEGER,
				phone: '+251 11 557 8800',
				email: 'purchasing@entotoview.example.com',
				tin: '0034217788',
				address: 'Kazanchis, Addis Ababa',
				note: 'Espresso sacks for the lobby bar; private-label bags for the rooms. Pays monthly.',
				creditLimit: 300_000,
				creditDays: 30,
				withholdsTax: true
			},
			{
				name: MESOB,
				phone: '+251 911 337 905',
				address: 'Kazanchis, Addis Ababa',
				note: 'Weekly; pays half on delivery by Telebirr.',
				creditLimit: 60_000,
				creditDays: 15
			},
			{
				name: LOMI,
				phone: '+251 11 667 2045',
				email: 'buyer@lomisupermarket.example.com',
				tin: '0052908813',
				address: 'CMC, Addis Ababa',
				note: 'Shelf stock by the carton every ten days; account looked after by Abenezer.',
				creditLimit: 150_000,
				creditDays: 30,
				withholdsTax: true
			},
			{
				name: BISRAT,
				phone: '+251 913 450 662',
				address: 'Piassa, Addis Ababa',
				note: 'Small shop; buys bundles of six, cash only.',
				creditLimit: 0
			},
			{
				name: ADAMA,
				phone: '+251 22 111 4590',
				email: 'orders@adamafresh.example.com',
				tin: '0061182270',
				address: 'Adama, Kebele 04',
				note: 'Distributor for Adama, Mojo and Bishoftu. Collects by its own truck every two weeks.',
				creditLimit: 400_000,
				creditDays: 21,
				withholdsTax: true
			},
			{
				name: HORIZON,
				phone: '+251 11 470 9921',
				address: 'Bole Lemi, Addis Ababa',
				note: 'Office kitchens: drip boxes and house blend, monthly, delivered.',
				creditLimit: 50_000,
				creditDays: 30
			},
			{
				name: SODO,
				phone: '+251 46 551 2287',
				address: 'Wolaita Sodo, main market',
				note: 'Trader; collects at the Hawassa depot every two weeks.',
				creditLimit: 150_000,
				creditDays: 14
			},
			{
				name: RESORT,
				phone: '+251 46 220 9010',
				tin: '0044908127',
				address: 'Hawassa, lakeside road',
				note: 'Breakfast buffet and the bar. Weekly.',
				creditLimit: 100_000,
				creditDays: 30
			},
			{
				name: SELAM,
				phone: '+251 911 402 778',
				note: 'Regular at the Bole shop; sends her friends with her code.',
				creditLimit: 0
			},
			{
				name: HAMPERS,
				phone: '+251 930 551 204',
				note: 'Corporate holiday hampers; asked for a proforma on 200 gift boxes.'
			}
		],
		biz.users.get('owner')!
	);

	await addItems(
		tx,
		biz,
		ITEMS.map((i) => ({ ...i, supplier: supplierOf(i.sku) })),
		biz.users.get('owner')!
	);

	// Four price tiers: retail is the list price; the rest per bag, with a better price by the carton.
	const tier = (off: number, cartonOff: number) =>
		ITEMS.filter((i) => i.price && !i.kit && !UNSTOCKED.has(i.sku)).flatMap((i) => {
			const bag = Math.round((i.price! * (1 - off)) / 5) * 5;
			const carton = PACK.get(`${i.sku}:Carton`);
			return [
				{ sku: i.sku, price: bag },
				...(carton
					? [
							{
								sku: i.sku,
								unit: 'Carton',
								price: Math.round((i.price! * (1 - cartonOff) * carton) / 10) * 10
							}
						]
					: [])
			];
		});
	const owner = biz.users.get('owner')!;
	const cafes = await addPriceList(tx, biz, 'Cafés & hotels', tier(0.08, 0.1), owner);
	const shops = await addPriceList(tx, biz, 'Shops (wholesale)', tier(0.12, 0.15), owner);
	const distributors = await addPriceList(tx, biz, 'Distributors', tier(0.18, 0.22), owner);
	await assignPriceList(tx, biz, cafes, [SHEGER, MESOB, RESORT, HORIZON]);
	await assignPriceList(tx, biz, shops, [LOMI, BISRAT]);
	await assignPriceList(tx, biz, distributors, [ADAMA, SODO]);

	// ── Who sells, and what they earn ───────────────────────────────────────────────────────
	// Set up before the first sale, so every sale is credited and earns as it is posted.
	// Commission differs by product: 2% on anything, more on single origin and gift sets, a
	// fixed amount per café sack, nothing on delivery. Agents have deals of their own.
	const { people } = await addSalesTeam(tx, biz, {
		staff: [
			{ user: 'cashier', target: 250_000, code: 'HANNA' },
			{ user: 'rep', target: 900_000, code: 'BIRUK' },
			{ user: 'hawrep', target: 400_000, code: 'LIYA' }
		],
		brokers: [
			{
				name: 'Abenezer Kassa',
				phone: '+251 912 118 430',
				code: 'ABEN',
				target: 300_000,
				tin: '0102244871',
				note: 'Agent: looks after supermarket accounts'
			},
			{
				name: 'Hirut Desta',
				phone: '+251 911 905 316',
				code: 'HIRUT5',
				discount: 5,
				note: 'Agent: brings in hotels; her code gives them 5% off'
			}
		],
		referrers: [{ customer: SELAM, code: 'SELAM5', discount: 5 }],
		codes: [
			{
				code: 'MESKEL15',
				discount: 15,
				validFrom: day(-85),
				validTo: day(-70),
				note: 'Meskel holiday offer at the Bole shop'
			},
			{
				code: 'BUNA10',
				discount: 10,
				validFrom: day(-30),
				validTo: day(30),
				maxUses: 300,
				note: 'New 250 g bags: 10% off at the shop'
			},
			{
				code: 'GENNA20',
				discount: 20,
				validFrom: day(10),
				validTo: day(19),
				note: 'Genna (Christmas) gift boxes'
			},
			{ code: 'STAFF20', discount: 20, maxUses: 60, note: 'Staff buying for home' }
		],
		rules: [
			{ basis: 'sale', rate: 2, note: 'Everything, unless a rule below says otherwise' },
			{ category: 'Single origin', basis: 'sale', rate: 3 },
			{ category: 'Gift sets', basis: 'sale', rate: 6 },
			{ category: 'Drip bags', basis: 'sale', rate: 4 },
			{ category: 'Services', basis: 'none', rate: 0, note: 'No commission on delivery or labels' },
			{
				item: 'SIG-250G',
				basis: 'sale',
				rate: 2.5,
				validTo: day(-31),
				note: 'Before the push on the 250 g bag'
			},
			{
				item: 'SIG-250G',
				basis: 'sale',
				rate: 4,
				validFrom: day(-30),
				note: 'Push on the 250 g bag'
			},
			{ item: 'YIR-250W', basis: 'sale', rate: 5 },
			{ item: 'ESP-1KG', basis: 'fixed', rate: 45, note: 'Birr per bag' },
			{ item: 'ESP-5KG', basis: 'fixed', rate: 200, note: 'Birr per sack' },
			{ item: 'SIG-5KG', basis: 'fixed', rate: 150, note: 'Birr per sack' },
			{ person: 'Abenezer Kassa', basis: 'profit', rate: 10, note: 'Agent: 10% of the profit' },
			{ person: 'Abenezer Kassa', category: 'Single origin', basis: 'profit', rate: 12 },
			{ person: 'Hirut Desta', item: 'ESP-5KG', basis: 'fixed', rate: 300 },
			{ person: 'Hirut Desta', item: 'SIG-5KG', basis: 'fixed', rate: 250 },
			{ person: SELAM, basis: 'sale', rate: 3, note: 'Referral: 3% of what her friends buy' }
		],
		tiers: [
			{ threshold: 150_000, bonusAmount: 1_500 },
			{ threshold: 300_000, bonusAmount: 4_000 },
			{ person: 'rep', threshold: 600_000, bonusPercent: 0.5 },
			{ person: 'rep', threshold: 900_000, bonusPercent: 1 }
		]
	});

	// ── Stock on hand, read from the ledger: sellable bags only (not expired, not held) ─────
	const skuOf = new Map([...biz.items].map(([sku, id]) => [id, sku]));
	const levels = new Map<string, Map<string, number>>();
	let levelsOn = '';
	/** What can be sold or sent from `loc` on `date`; cached until `changed()`. */
	const stockAt = async (loc: string, date: string) => {
		if (levelsOn !== date) {
			levels.clear();
			levelsOn = date;
		}
		let shelf = levels.get(loc);
		if (shelf) return shelf;
		const rows = await tx
			.select({ itemId: stockBalance.itemId, qty: sql<string>`SUM(${stockBalance.quantity})` })
			.from(stockBalance)
			.leftJoin(lot, eq(lot.id, stockBalance.lotId))
			.where(
				and(
					eq(stockBalance.locationId, biz.locations.get(loc)!),
					or(
						isNull(stockBalance.lotId),
						and(eq(lot.status, 'available'), or(isNull(lot.expiryDate), gte(lot.expiryDate, date)))
					)
				)
			)
			.groupBy(stockBalance.itemId);
		shelf = new Map(rows.map((r) => [skuOf.get(r.itemId)!, Number(r.qty)]));
		levels.set(loc, shelf);
		return shelf;
	};
	const changed = () => levels.clear();
	const have = (shelf: Map<string, number>, sku: string): number => {
		if (UNSTOCKED.has(sku)) return Infinity;
		const kit = KITS.get(sku);
		if (kit) return Math.min(...kit.map(([part, n]) => Math.floor(have(shelf, part) / n)));
		return shelf.get(sku) ?? 0;
	};
	const use = (shelf: Map<string, number>, sku: string, n: number) => {
		if (UNSTOCKED.has(sku)) return;
		const kit = KITS.get(sku);
		if (kit) for (const [part, per] of kit) use(shelf, part, n * per);
		else shelf.set(sku, (shelf.get(sku) ?? 0) - n);
	};
	/** Lines cut down to what is on the shelf (whole packs only), and taken off it. */
	const fit = (shelf: Map<string, number>, lines: [string, number, string?][]) => {
		const out: TillSale['lines'] = [];
		for (const [sku, qty, unit] of lines) {
			const f = factor(sku, unit);
			const n = Math.min(qty, Math.floor(have(shelf, sku) / f));
			if (n <= 0) continue;
			use(shelf, sku, n * f);
			out.push({ sku, qty: n, unit });
		}
		return out;
	};

	type Head = Omit<Parameters<typeof document>[2], 'type'>;
	/** A delivery of fresh batches: the lot is the supplier's prefix and the packing date. */
	const deliver = async (
		head: Head & { supplier: string },
		lines: { sku: string; qty: number; unit?: string; packedDaysAgo?: number; expiry?: string }[]
	) => {
		const specs: LineSpec[] = lines.map((l) => {
			const packed = addDays(head.date, -(l.packedDaysAgo ?? 2));
			return {
				sku: l.sku,
				qty: l.qty,
				unit: l.unit,
				cost: COST[l.sku] * factor(l.sku, l.unit),
				lot: `${LOT_PREFIX[head.supplier]}-${packed.slice(2).replaceAll('-', '')}`,
				expiry: l.expiry ?? addDays(packed, SHELF_LIFE)
			};
		});
		const id = await document(tx, biz, { type: 'receipt', ...head }, specs);
		changed();
		return id;
	};
	/**
	 * Brings `to` up to `levels` from `from` when it is down to half or less, as far as `from` has
	 * it. Cartons where a whole one fits. `short`: that many bags of one item never arrive.
	 */
	const topUp = async (
		date: string,
		from: string,
		to: string,
		want: Record<string, number>,
		extra: Partial<Head> & { by: string; short?: { sku: string; missing: number } }
	) => {
		const source = await stockAt(from, date);
		const target = await stockAt(to, date);
		const lines: LineSpec[] = [];
		for (const [sku, level] of Object.entries(want)) {
			const now = have(target, sku);
			if (now > level / 2) continue;
			const n = Math.min(level - now, have(source, sku));
			if (n > 0) lines.push({ sku, qty: n });
		}
		if (!lines.length) return null;
		const { short, ...head } = extra;
		const shortLine = short && lines.find((l) => l.sku === short.sku && l.qty > short.missing);
		const id = await document(
			tx,
			biz,
			{
				type: 'transfer',
				date,
				from,
				to,
				...head,
				...(shortLine && { arrived: [{ sku: shortLine.sku, qty: shortLine.qty - short!.missing }] })
			},
			lines
		);
		changed();
		return id;
	};

	// ── Opening stock, eleven weeks ago ─────────────────────────────────────────────────────
	const opening = day(-77);
	const roasteryReceipts: { id: number; date: string }[] = [];
	roasteryReceipts.push({
		id: await deliver(
			{
				date: opening,
				to: WAREHOUSE,
				supplier: ROASTERY,
				reference: 'JHR-DN-1180',
				note: 'Opening stock from the roastery.',
				by: 'store'
			},
			[
				...ROASTERY_SKUS.map((sku) => ({ sku, qty: WAREHOUSE_LEVEL[sku] })),
				// An older batch of Limu that came over with the opening stock: best before in
				// late December — it will not all sell in time.
				{ sku: 'LIM-1KG', qty: 120, packedDaysAgo: 230, expiry: day(-6) }
			]
		),
		date: opening
	});
	const hambela1 = await deliver(
		{
			date: day(-76),
			to: WAREHOUSE,
			supplier: HAMBELA,
			reference: 'HHU-INV-0921',
			by: 'store'
		},
		[
			{ sku: 'GUJ-250W', qty: 10, unit: 'Carton', packedDaysAgo: 12 },
			{ sku: 'GUJ-1KG', qty: 8, unit: 'Carton', packedDaysAgo: 12 }
		]
	);
	const harar1 = await deliver(
		{ date: day(-76), to: WAREHOUSE, supplier: HARAR, reference: 'HGR-0455', by: 'store' },
		[
			{ sku: 'HAR-250G', qty: 8, unit: 'Carton', packedDaysAgo: 20 },
			// Bought short-dated at a discount: best before a little over two weeks from now.
			{ sku: 'HAR-500G', qty: 8, unit: 'Carton', packedDaysAgo: 210, expiry: day(17) }
		]
	);
	const wondo1 = await deliver(
		{ date: day(-75), to: WAREHOUSE, supplier: WONDO, reference: 'WGD-2611-07', by: 'store' },
		[
			{ sku: 'DRP-YIR10', qty: 12, unit: 'Carton', packedDaysAgo: 15 },
			{ sku: 'DRP-SIG10', qty: 12, unit: 'Carton', packedDaysAgo: 15 }
		]
	);

	const van = { driver: 'Girma', plate: '3-B41207', receivedBy: 'cashier' };
	const truck = { driver: 'Abdi', plate: '3-A90512 (ISUZU NPR)', receivedBy: 'hawstore' };
	await topUp(day(-75), WAREHOUSE, BOLE_STORE, BOLE_STORE_LEVEL, { by: 'store', ...van });
	await topUp(day(-75), BOLE_STORE, BOLE, BOLE_SHELF, { by: 'cashier' });
	await topUp(day(-75), WAREHOUSE, HAWASSA, HAWASSA_LEVEL, {
		by: 'store',
		party: 'Company truck',
		...truck
	});

	// ── Eleven weeks of trading ─────────────────────────────────────────────────────────────
	const rand = seeded(1983);
	const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
	const weighted = (weights: Record<string, number>, ok: (sku: string) => boolean) => {
		const entries = Object.entries(weights).filter(([sku]) => ok(sku));
		const total = entries.reduce((s, [, w]) => s + w, 0);
		let r = rand() * total;
		for (const [sku, w] of entries) if ((r -= w) <= 0) return sku;
		return entries.at(-1)?.[0];
	};
	let refNo = 0;
	const ref = (tag = 'JH') => `${tag}${(530_000 + ++refNo * 41).toString(36).toUpperCase()}`;

	/** Someone at the Bole counter: a bag or two, sometimes a bundle, a gift box near Genna. */
	const walkIn = (shelf: Map<string, number>, d: number): TillSale | null => {
		const weights = { ...RETAIL_WEIGHT };
		if (d >= -16) {
			weights['GFT-TRIO'] = 5;
			weights['GFT-HOL'] = 5;
		}
		const lines: TillSale['lines'] = [];
		const n = 1 + Math.floor(rand() * rand() * 3);
		for (let i = 0; i < n; i++) {
			const sku = weighted(weights, (s) => have(shelf, s) > 0 && !lines.some((l) => l.sku === s));
			if (!sku) break;
			if (PACK.has(`${sku}:Bundle`) && rand() < 0.05 && have(shelf, sku) >= 6) {
				lines.push(...fit(shelf, [[sku, 1, 'Bundle']]));
				continue;
			}
			lines.push(...fit(shelf, [[sku, rand() < 0.2 ? 2 : 1]]));
		}
		if (!lines.length) return null;
		const bags = lines.reduce((s, l) => s + l.qty * factor(l.sku, l.unit), 0);
		if (bags >= 6 && rand() < 0.5) lines.push({ sku: 'SRV-DEL', qty: 1 });

		const r = rand();
		const promoCode =
			d >= -30 && r < 0.15
				? 'BUNA10'
				: d <= -70 && r < 0.25
					? 'MESKEL15'
					: r > 0.96
						? 'SELAM5'
						: undefined;
		const m = rand();
		const pay: TillSale['pay'] =
			m < 0.5
				? [{ method: 'Cash', rest: true }]
				: m < 0.85
					? [{ method: 'Telebirr', rest: true, reference: ref('CI') }]
					: [{ method: 'CBE Birr', rest: true, reference: ref('CB') }];
		return { lines, pay, promoCode };
	};

	// Sales to named customers, kept for their payments later.
	const sold = new Map<string, { id: number; date: string }[]>();
	/** A wholesale order out of `from`, cut down to what is there; on account unless paid. */
	const order = async (
		d: number,
		from: string,
		by: string,
		customer: string,
		lines: [string, number, string?][],
		opts: {
			pay?: TillSale['pay'];
			promoCode?: string;
			note?: string;
			services?: [string, number][];
		} = {}
	) => {
		const shelf = await stockAt(from, day(d));
		const goods = fit(shelf, lines);
		if (!goods.length) return null;
		const id = await recordSale(
			tx,
			biz,
			{ by, location: from, date: day(d) },
			{
				customer,
				lines: [...goods, ...(opts.services ?? []).map(([sku, qty]) => ({ sku, qty }))],
				pay: opts.pay ?? [],
				promoCode: opts.promoCode,
				note: opts.note
			}
		);
		const list = sold.get(customer) ?? [];
		list.push({ id, date: day(d) });
		sold.set(customer, list);
		return id;
	};
	const vary = (n: number) => Math.max(1, Math.round(n * (0.7 + rand() * 0.6)));

	// Things that happened on particular days, run before that day's selling.
	const events = new Map<number, () => Promise<unknown>>();
	const on = (d: number, run: () => Promise<unknown>) => {
		const before = events.get(d);
		events.set(d, before ? async () => (await before(), run()) : run);
	};

	// Private-label bags for the hotel's rooms, packed with its name on the sleeve.
	on(-52, () =>
		order(-52, WAREHOUSE, 'rep', SHEGER, [['SIG-250G', 5, 'Carton']], {
			services: [
				['SRV-LABEL', 120],
				['SRV-DEL', 1]
			],
			promoCode: 'HIRUT5',
			note: '120 bags with Entoto View sleeves for the guest rooms.'
		})
	);
	// Mesob returns two espresso bags whose seals split.
	let mesobSale = 0;
	on(-45, async () => {
		mesobSale =
			(await order(
				-45,
				WAREHOUSE,
				'rep',
				MESOB,
				[
					['ESP-1KG', 1, 'Carton'],
					['SIG-1KG', 4]
				],
				{
					pay: [{ method: 'Telebirr', amount: 6_000, reference: ref('CI') }]
				}
			)) ?? 0;
	});
	on(-43, async () => {
		if (!mesobSale) return;
		await returnGoods(
			tx,
			biz,
			{
				of: mesobSale,
				date: day(-43),
				by: 'manager',
				note: 'Two bags had split seals on delivery; credited to the account.'
			},
			{ 'ESP-1KG': 2 }
		);
		changed();
	});
	// More Guji and Harar, ordered and received.
	on(-40, async () => {
		const po = await purchaseOrderSeed(
			tx,
			biz,
			{
				supplier: HAMBELA,
				deliverTo: WAREHOUSE,
				date: day(-46),
				expected: day(-40),
				by: 'manager'
			},
			[
				{ sku: 'GUJ-250W', qty: 12, unit: 'Carton', price: COST['GUJ-250W'] * 24 },
				{ sku: 'GUJ-1KG', qty: 6, unit: 'Carton', price: COST['GUJ-1KG'] * 6 }
			]
		);
		const packed = day(-48).slice(2).replaceAll('-', '');
		const grn = await receiveOrder(
			tx,
			biz,
			po,
			{ date: day(-40), by: 'store', reference: 'HHU-INV-1007' },
			{
				'GUJ-250W': { lot: `HHU-${packed}`, expiry: addDays(day(-48), SHELF_LIFE) },
				'GUJ-1KG': { lot: `HHU-${packed}`, expiry: addDays(day(-48), SHELF_LIFE) }
			}
		);
		changed();
		await money(tx, biz, {
			direction: 'out',
			settle: true,
			date: day(-38),
			method: 'Bank transfer — CBE',
			purpose: 'purchase',
			party: HAMBELA,
			reference: 'FT26HHU1007',
			receipt: 'HHU-INV-1007',
			branch: 'KAL',
			by: 'clerk',
			verifiedBy: 'manager',
			documents: [grn]
		});
	});
	let harar2 = 0;
	on(-35, async () => {
		harar2 = await deliver(
			{ date: day(-35), to: WAREHOUSE, supplier: HARAR, reference: 'HGR-0512', by: 'store' },
			[
				{ sku: 'HAR-250G', qty: 10, unit: 'Carton', packedDaysAgo: 6 },
				{ sku: 'HAR-500G', qty: 6, unit: 'Carton', packedDaysAgo: 6 }
			]
		);
		await money(tx, biz, {
			direction: 'out',
			settle: true,
			date: day(-35),
			method: 'Cheque',
			purpose: 'purchase',
			party: HARAR,
			reference: 'CHQ 00451872',
			receipt: 'HGR-0512',
			branch: 'KAL',
			by: 'clerk',
			verifiedBy: 'owner',
			documents: [harar2]
		});
	});
	// Marketing's tasting at the Bole shop and at a hotel fair: issued from the warehouse.
	on(-40, async () => {
		await requisitionSeed(
			tx,
			biz,
			{
				department: 'Marketing',
				date: day(-40),
				location: WAREHOUSE,
				by: 'marketing',
				approver: 'manager',
				upTo: 'issued',
				note: 'Hotel & café expo at Millennium Hall: cupping table and samples'
			},
			[
				{ sku: 'YIR-250W', qty: 12 },
				{ sku: 'GUJ-250W', qty: 6 },
				{ sku: 'ESP-1KG', qty: 2 }
			]
		);
		changed();
	});
	// Rain got into the Hawassa depot through a cracked roof sheet: written off with the owner's say.
	on(-25, async () => {
		const shelf = await stockAt(HAWASSA, day(-25));
		const n = Math.min(12, have(shelf, 'SID-250G'));
		if (n <= 0) return;
		await document(
			tx,
			biz,
			{
				type: 'adjustment',
				date: day(-25),
				from: HAWASSA,
				reason: 'damage',
				note: 'Rain through a cracked roof sheet; the bags were soaked. Roof fixed the same week.',
				by: 'hawstore'
			},
			[{ sku: 'SID-250G', qty: -n }]
		);
		changed();
	});
	// Drip bags: ordered, half of it came.
	on(-10, async () => {
		const po = await purchaseOrderSeed(
			tx,
			biz,
			{
				supplier: WONDO,
				deliverTo: WAREHOUSE,
				date: day(-20),
				expected: day(-10),
				by: 'manager',
				note: 'For the holiday gift boxes.'
			},
			[
				{ sku: 'DRP-YIR10', qty: 15, unit: 'Carton', price: COST['DRP-YIR10'] * 20 },
				{ sku: 'DRP-SIG10', qty: 10, unit: 'Carton', price: COST['DRP-SIG10'] * 20 }
			]
		);
		const packed = day(-14);
		await receiveOrder(
			tx,
			biz,
			po,
			{ date: day(-10), by: 'store', reference: 'WGD-2612-03' },
			{
				'DRP-YIR10': {
					qty: 8,
					lot: `WGD-${packed.slice(2).replaceAll('-', '')}`,
					expiry: addDays(packed, SHELF_LIFE)
				},
				'DRP-SIG10': { qty: 0 }
			}
		);
		changed();
	});
	// A customer at Bole found the Harar from the second batch flat: the batch is held, checked,
	// and what is still in the warehouse goes back to Harar Gey for credit.
	on(-8, async () => {
		if (!harar2) return;
		const lotNo = `HGR-${day(-41).slice(2).replaceAll('-', '')}`;
		await setLotStatus(
			tx,
			biz,
			'HAR-250G',
			lotNo,
			'quarantine',
			'Customer complaint: flat taste, some valves not sealing. Held until Harar Gey checks it.'
		);
		changed();
	});
	on(-4, async () => {
		if (!harar2) return;
		const lotNo = `HGR-${day(-41).slice(2).replaceAll('-', '')}`;
		const [row] = await tx
			.select({ qty: sql<string>`SUM(${stockBalance.quantity})` })
			.from(stockBalance)
			.innerJoin(lot, eq(lot.id, stockBalance.lotId))
			.where(
				and(
					eq(stockBalance.locationId, biz.locations.get(WAREHOUSE)!),
					eq(lot.itemId, biz.items.get('HAR-250G')!),
					eq(lot.lotNumber, lotNo)
				)
			);
		const n = Math.floor(Number(row?.qty ?? 0));
		if (n <= 0) return;
		await returnGoods(
			tx,
			biz,
			{
				of: harar2,
				date: day(-4),
				by: 'manager',
				note: `Batch ${lotNo}: valves not sealing. Harar Gey credits the next delivery.`
			},
			{ 'HAR-250G': n }
		);
		changed();
	});
	// The old Limu batch expired on day -6: what is left anywhere is written off.
	on(-3, async () => {
		const rows = await tx
			.select({
				locationId: stockBalance.locationId,
				itemId: stockBalance.itemId,
				lotNumber: lot.lotNumber,
				qty: stockBalance.quantity
			})
			.from(stockBalance)
			.innerJoin(lot, eq(lot.id, stockBalance.lotId))
			.where(
				and(
					eq(stockBalance.orgId, biz.orgId),
					lt(lot.expiryDate, day(-3)),
					gt(stockBalance.quantity, 0)
				)
			);
		const locName = new Map([...biz.locations].map(([name, id]) => [id, name]));
		for (const r of rows) {
			const from = locName.get(r.locationId);
			if (!from || from.endsWith('transit')) continue;
			await document(
				tx,
				biz,
				{
					type: 'adjustment',
					date: day(-3),
					from,
					reason: 'expiry',
					note: `Batch ${r.lotNumber} passed its best-before date; bags opened for staff tasting and the rest disposed of.`,
					by: from === HAWASSA ? 'hawstore' : 'store'
				},
				[{ sku: skuOf.get(r.itemId)!, qty: -Number(r.qty), fromLot: r.lotNumber }]
			);
		}
		changed();
	});
	// Month-end count of the Bole shop floor: two bags short, one box over.
	on(-15, async () => {
		const shelf = await stockAt(BOLE, day(-15));
		const differences = [
			...(have(shelf, 'SIG-250G') >= 2 ? [{ sku: 'SIG-250G', delta: -2 }] : []),
			...(have(shelf, 'DRP-SIG10') >= 1 ? [{ sku: 'DRP-SIG10', delta: 1 }] : [])
		];
		await stockTake(
			tx,
			biz,
			{ location: BOLE, date: day(-15), by: 'cashier', note: 'Month-end count' },
			differences
		);
		changed();
	});

	// ── The days themselves ─────────────────────────────────────────────────────────────────
	for (let d = -74; d <= -1; d++) {
		const date = day(d);
		const weekday = (d + 77) % 7; // 0: the day the opening stock came
		await events.get(d)?.();

		// Monday: the roastery's weekly delivery tops the warehouse up.
		if (weekday === 0) {
			const shelf = await stockAt(WAREHOUSE, date);
			const lines = ROASTERY_SKUS.flatMap((sku) => {
				const need = WAREHOUSE_LEVEL[sku] - have(shelf, sku);
				if (need < WAREHOUSE_LEVEL[sku] * 0.25) return [];
				const carton = PACK.get(`${sku}:Carton`);
				return carton
					? [{ sku, qty: Math.ceil(need / carton), unit: 'Carton' }]
					: [{ sku, qty: need }];
			});
			if (lines.length) {
				roasteryReceipts.push({
					id: await deliver(
						{
							date,
							to: WAREHOUSE,
							supplier: ROASTERY,
							reference: `JHR-DN-${1180 + roasteryReceipts.length * 7}`,
							by: 'store'
						},
						lines
					),
					date
				});
			}
		}
		// Tuesday: the van restocks the Bole shop's back store.
		if (weekday === 1) {
			await topUp(date, WAREHOUSE, BOLE_STORE, BOLE_STORE_LEVEL, { by: 'store', ...van });
		}
		// Every other Thursday: the truck to Hawassa. One run arrived a carton short of Sidama.
		if (weekday === 3 && Math.floor((d + 77) / 7) % 2 === 1) {
			await topUp(date, WAREHOUSE, HAWASSA, HAWASSA_LEVEL, {
				by: 'store',
				party: 'Company truck',
				...truck,
				...(d === -53 && { short: { sku: 'SID-250G', missing: 6 } })
			});
		}
		// The shop floor is filled from the back store whenever it runs down.
		await topUp(date, BOLE_STORE, BOLE, BOLE_SHELF, { by: 'cashier' });

		// The Bole shop: closed on some Sundays.
		if (!(weekday === 6 && rand() < 0.5)) {
			const shelf = await stockAt(BOLE, date);
			const count = 6 + Math.floor(rand() * 7) + (d >= -16 ? 4 : 0);
			const sales: TillSale[] = [];
			for (let i = 0; i < count; i++) {
				const s = walkIn(shelf, d);
				if (s) sales.push(s);
			}
			// A neighbour's office buys a bundle on the regular's code once a week.
			if (weekday === 2) {
				const lines = fit(shelf, [['SID-250G', 1, 'Bundle']]);
				if (lines.length)
					sales.push({
						lines,
						pay: [{ method: 'Telebirr', rest: true, reference: ref('CI') }],
						promoCode: 'SELAM5'
					});
			}
			if (sales.length) {
				const off = d === -38 ? -100 : d === -12 ? 50 : 0;
				await tillShift(
					tx,
					biz,
					{ by: 'cashier', location: BOLE, float: 2000, date, countedOff: off },
					sales
				);
			}
		}

		// Addis wholesale, out of the warehouse.
		if (weekday === 2) {
			await order(
				d,
				WAREHOUSE,
				'rep',
				SHEGER,
				[
					['ESP-5KG', vary(3)],
					['SIG-5KG', vary(2)],
					['DRP-YIR10', 1, 'Carton']
				],
				{ promoCode: 'HIRUT5', services: [['SRV-DEL', 1]] }
			);
		}
		if (weekday === 4) {
			await order(
				d,
				WAREHOUSE,
				'rep',
				MESOB,
				[
					['ESP-1KG', vary(6)],
					['SIG-1KG', vary(3)]
				],
				{ pay: [{ method: 'Telebirr', amount: 5_000, reference: ref('CI') }] }
			);
		}
		if ((d + 77) % 10 === 3) {
			await order(
				d,
				WAREHOUSE,
				'rep',
				LOMI,
				[
					['SIG-250G', vary(3), 'Carton'],
					['YIR-250W', vary(2), 'Carton'],
					['SID-250G', vary(2), 'Carton'],
					['HAR-250G', 1, 'Carton'],
					['DRP-SIG10', 1, 'Carton']
				],
				{ promoCode: 'ABEN' }
			);
		}
		if ((d + 77) % 6 === 1) {
			await order(
				d,
				WAREHOUSE,
				'rep',
				BISRAT,
				[
					['SIG-250G', vary(3), 'Bundle'],
					['SID-250G', vary(2), 'Bundle'],
					['SIG-500G', vary(4)]
				],
				{ pay: [{ method: 'Cash', rest: true }] }
			);
		}
		if ((d + 77) % 14 === 5) {
			await order(d, WAREHOUSE, 'rep', ADAMA, [
				['SIG-250G', vary(8), 'Carton'],
				['SIG-500G', vary(4), 'Carton'],
				['SID-250G', vary(4), 'Carton'],
				['YIR-250W', vary(2), 'Carton'],
				['LIM-500G', vary(2), 'Carton'],
				['ESP-1KG', vary(2), 'Carton']
			]);
		}
		if ((d + 77) % 30 === 8) {
			await order(
				d,
				WAREHOUSE,
				'rep',
				HORIZON,
				[
					['DRP-SIG10', 2, 'Carton'],
					['DRP-YIR10', 1, 'Carton'],
					['SIG-500G', 6]
				],
				{ services: [['SRV-DEL', 1]] }
			);
		}

		// Hawassa, out of the depot.
		if (weekday === 3) {
			await order(d, HAWASSA, 'hawrep', RESORT, [
				['ESP-1KG', vary(4)],
				['SIG-1KG', vary(4)],
				['SIG-5KG', 1]
			]);
		}
		if ((d + 77) % 14 === 9) {
			await order(d, HAWASSA, 'hawrep', SODO, [
				['SIG-250G', vary(3), 'Carton'],
				['SID-250G', vary(3), 'Carton'],
				['SID-500G', vary(2), 'Carton'],
				['LIM-1KG', vary(2), 'Carton']
			]);
		}
		// Small shops around Hawassa: a bundle or a few bags, cash, nobody named.
		if (weekday === 1 || weekday === 5) {
			const shelf = await stockAt(HAWASSA, date);
			const lines = fit(shelf, [
				[pick(['SIG-250G', 'SID-250G', 'SIG-250G']), 1 + Math.floor(rand() * 2), 'Bundle'],
				[pick(['SIG-500G', 'SID-500G', 'LIM-500G', 'LIM-1KG']), 2 + Math.floor(rand() * 4)]
			]);
			if (lines.length) {
				await recordSale(
					tx,
					biz,
					{ by: 'hawrep', location: HAWASSA, date },
					{ lines, pay: [{ method: rand() < 0.6 ? 'Cash' : 'Telebirr', rest: true }] }
				);
			}
		}
	}

	// ── Customers paying ────────────────────────────────────────────────────────────────────
	/** Pays the customer's sales up to `upTo` (their totals, less any withholding). */
	const settle = async (
		customer: string,
		upTo: number,
		date: number,
		method: string,
		reference: string
	) => {
		const docs = (sold.get(customer) ?? []).filter((s) => s.date <= day(upTo));
		const paidAlready = paid.get(customer) ?? 0;
		const toPay = docs.slice(paidAlready);
		if (!toPay.length) return;
		paid.set(customer, docs.length);
		await money(tx, biz, {
			direction: 'in',
			settle: true,
			date: day(date),
			method,
			purpose: 'sale',
			reference,
			branch: customer === SODO || customer === RESORT ? 'HAW' : 'KAL',
			by: 'clerk',
			verifiedBy: 'manager',
			documents: toPay.map((s) => s.id)
		});
	};
	const paid = new Map<string, number>();
	// The hotel pays monthly, keeping back withholding; the last month is still open.
	await settle(SHEGER, -46, -40, 'Bank transfer — CBE', 'FT26EVH1104');
	await settle(SHEGER, -16, -10, 'Bank transfer — CBE', 'FT26EVH1205');
	// The supermarket pays thirty days on; its latest deliveries are not yet due.
	await settle(LOMI, -50, -22, 'Cheque', 'CHQ 00317725');
	// The distributor is behind: one payment so far.
	await settle(ADAMA, -60, -35, 'Bank transfer — other bank', 'AWB-TT-882104');
	await settle(HORIZON, -40, -18, 'Bank transfer — CBE', 'FT26HTP0098');
	await settle(SODO, -46, -30, 'Telebirr', 'CI8SODO2210');
	await settle(RESORT, -30, -20, 'Bank transfer — CBE', 'FT26LRH3301');
	// Mesob pays the rest of what it owes now and then.
	await money(tx, biz, {
		direction: 'in',
		amount: 25_000,
		date: day(-20),
		method: 'Telebirr',
		purpose: 'sale',
		customer: MESOB,
		party: MESOB,
		reference: ref('CI'),
		branch: 'KAL',
		by: 'clerk',
		verifiedBy: 'manager'
	});

	// ── Paying for stock ────────────────────────────────────────────────────────────────────
	// The roastery is paid monthly for the month's deliveries; the latest month is still open.
	const roasteryUpTo = [day(-47), day(-19)];
	let from = 0;
	for (const [i, upTo] of roasteryUpTo.entries()) {
		const batch = roasteryReceipts.filter((r) => r.date <= upTo).slice(from);
		from += batch.length;
		if (!batch.length) continue;
		await money(tx, biz, {
			direction: 'out',
			settle: true,
			date: addDays(upTo, 3),
			method: 'Bank transfer — CBE',
			purpose: 'purchase',
			party: ROASTERY,
			reference: `FT26JHR${i + 1}0${batch.length}`,
			description: `Roastery deliveries up to ${upTo}`,
			branch: 'KAL',
			by: 'clerk',
			verifiedBy: 'owner',
			documents: batch.map((r) => r.id)
		});
	}
	for (const [doc, supplier, date, reference] of [
		[hambela1, HAMBELA, -74, 'FT26HHU0921'],
		[harar1, HARAR, -74, 'CHQ 00451790'],
		[wondo1, WONDO, -70, 'CI7WGD261107']
	] as const) {
		await money(tx, biz, {
			direction: 'out',
			settle: true,
			date: day(date),
			method: reference.startsWith('CHQ')
				? 'Cheque'
				: reference.startsWith('CI')
					? 'Telebirr'
					: 'Bank transfer — CBE',
			purpose: 'purchase',
			party: supplier,
			reference,
			branch: 'KAL',
			by: 'clerk',
			verifiedBy: 'manager',
			documents: [doc]
		});
	}

	// ── Rent, salaries and bills ───────────────────────────────────────────────────────────
	for (const [d, month] of [
		[-72, 'Tikimt'],
		[-42, 'Hidar'],
		[-12, 'Tahsas']
	] as const) {
		const tag = month.slice(0, 3).toUpperCase();
		const bill = (
			amount: number,
			days: number,
			category: string,
			party: string,
			description: string,
			branch?: string,
			method = 'Bank transfer — CBE'
		) =>
			money(tx, biz, {
				direction: 'out',
				amount,
				date: day(d + days),
				method,
				purpose: 'expense',
				category,
				party,
				reference: `${tag}-${category.slice(0, 3).toUpperCase()}-${branch ?? 'ALL'}`,
				description,
				branch,
				by: 'clerk',
				verifiedBy: 'owner'
			});
		await bill(
			90_000,
			0,
			'Rent',
			'Kality industrial zone landlord',
			`Warehouse rent, ${month}`,
			'KAL'
		);
		await bill(65_000, 0, 'Rent', 'Atlas building management', `Bole shop rent, ${month}`, 'BOL');
		await bill(28_000, 1, 'Rent', 'Ato Desalegn Wolde', `Hawassa depot rent, ${month}`, 'HAW');
		await bill(142_000, 2, 'Salaries', 'Staff payroll (9 people)', `Salaries, ${month}`);
		await bill(
			6_400,
			4,
			'Electricity & water',
			'Ethiopian Electric Utility',
			`Warehouse and shop, ${month}`
		);
		await bill(
			3_900,
			5,
			'Phone & internet',
			'Ethio telecom',
			`Internet and phones, ${month}`,
			undefined,
			'Telebirr'
		);
		await bill(
			18_500,
			8,
			'Fuel & vehicles',
			'Total Kality station',
			`Fuel for the van and the Hawassa truck, ${month}`,
			'KAL',
			'Cash'
		);
		await bill(
			21_000,
			10,
			'Packaging & labels',
			'Addis Print & Pack',
			`Gift boxes, private-label sleeves and carton stickers, ${month}`,
			'KAL'
		);
	}
	await money(tx, biz, {
		direction: 'out',
		amount: 35_000,
		date: day(-41),
		method: 'Bank transfer — CBE',
		purpose: 'expense',
		category: 'Advertising',
		party: 'Millennium Hall expo office',
		reference: 'EXPO-HC-2026',
		description: 'Stand at the hotel & café expo',
		by: 'clerk',
		verifiedBy: 'owner'
	});

	// ── Commission paid for the first weeks ─────────────────────────────────────────────────
	for (const [who, method] of [
		['rep', 'Bank transfer — CBE'],
		['cashier', 'Telebirr'],
		['Abenezer Kassa', 'Bank transfer — CBE'],
		['Hirut Desta', 'Telebirr']
	] as const) {
		await payCommissionSeed(tx, biz, {
			personId: people.get(who)!,
			upTo: day(-31),
			date: day(-28),
			method,
			by: 'manager',
			reference: `COM-${day(-31).slice(0, 7)}-${people.get(who)}`
		});
	}

	// ── What is waiting today ───────────────────────────────────────────────────────────────
	// This week's roastery order, placed; the next Guji order; Harar's still being priced.
	await purchaseOrderSeed(
		tx,
		biz,
		{
			supplier: ROASTERY,
			deliverTo: WAREHOUSE,
			date: day(-1),
			expected: day(2),
			reference: 'Production week 51',
			by: 'manager'
		},
		[
			{ sku: 'SIG-250G', qty: 20, unit: 'Carton', price: COST['SIG-250G'] * 24 },
			{ sku: 'YIR-250W', qty: 10, unit: 'Carton', price: COST['YIR-250W'] * 24 },
			{ sku: 'SIG-500G', qty: 10, unit: 'Carton', price: COST['SIG-500G'] * 12 },
			{ sku: 'ESP-5KG', qty: 12, price: COST['ESP-5KG'] }
		]
	);
	await purchaseOrderSeed(
		tx,
		biz,
		{
			supplier: HAMBELA,
			deliverTo: WAREHOUSE,
			date: day(-2),
			expected: day(6),
			by: 'manager'
		},
		[{ sku: 'GUJ-250W', qty: 10, unit: 'Carton', price: COST['GUJ-250W'] * 24 }]
	);
	await purchaseOrderSeed(
		tx,
		biz,
		{ supplier: HARAR, deliverTo: WAREHOUSE, date: day(0), by: 'clerk', draft: true },
		[
			{ sku: 'HAR-250G', qty: 8, unit: 'Carton', price: COST['HAR-250G'] * 24 },
			{ sku: 'HAR-500G', qty: 4, unit: 'Carton', price: COST['HAR-500G'] * 12 }
		]
	);
	// The roastery's delivery this morning, typed in by the clerk, waiting to be checked and posted.
	await document(
		tx,
		biz,
		{
			type: 'receipt',
			date: day(0),
			to: WAREHOUSE,
			supplier: ROASTERY,
			reference: 'JHR-DN-1291',
			by: 'clerk',
			draft: true
		},
		[
			{
				sku: 'ESP-1KG',
				qty: 8,
				unit: 'Carton',
				cost: COST['ESP-1KG'] * 6,
				lot: `JH-${day(-1).slice(2).replaceAll('-', '')}`,
				expiry: addDays(day(-1), SHELF_LIFE)
			},
			{
				sku: 'SIG-1KG',
				qty: 6,
				unit: 'Carton',
				cost: COST['SIG-1KG'] * 6,
				lot: `JH-${day(-1).slice(2).replaceAll('-', '')}`,
				expiry: addDays(day(-1), SHELF_LIFE)
			}
		]
	);
	// The truck is on its way to Hawassa.
	await topUp(day(0), WAREHOUSE, HAWASSA, HAWASSA_LEVEL, {
		by: 'store',
		party: 'Company truck',
		...truck,
		onTheRoad: true
	});

	// Tastings for the Genna bazaar: one approved and waiting, one just asked for.
	await requisitionSeed(
		tx,
		biz,
		{
			department: 'Marketing',
			date: day(-2),
			neededBy: day(3),
			location: WAREHOUSE,
			by: 'marketing',
			approver: 'manager',
			upTo: 'approved',
			approve: { 'DRP-YIR10': 6 },
			note: 'Genna bazaar at Bole: tasting table'
		},
		[
			{ sku: 'SIG-250G', qty: 12 },
			{ sku: 'DRP-YIR10', qty: 10 }
		]
	);
	await requisitionSeed(
		tx,
		biz,
		{
			department: 'Marketing',
			date: day(-1),
			neededBy: day(7),
			location: WAREHOUSE,
			by: 'marketing',
			upTo: 'submitted',
			note: 'Samples for three new hotels Hirut is talking to'
		},
		[
			{ sku: 'ESP-1KG', qty: 3 },
			{ sku: 'YIR-1KG', qty: 3 }
		]
	);

	// Proformas: the hotel accepted next month's order (stock is held for it); the hamper company
	// is deciding on 200 gift boxes; the resort's is a draft.
	await proforma(
		tx,
		biz,
		{
			customer: SHEGER,
			date: day(-2),
			location: WAREHOUSE,
			by: 'rep',
			reference: 'Ter order (January)',
			terms: 'Delivered weekly in four lots. Payment 30 days from each delivery.',
			validDays: 30,
			status: 'accepted'
		},
		[
			{ sku: 'ESP-5KG', qty: 8 },
			{ sku: 'SIG-5KG', qty: 6 }
		]
	);
	await proforma(
		tx,
		biz,
		{
			customer: HAMPERS,
			date: day(-3),
			location: WAREHOUSE,
			by: 'manager',
			reference: '200 corporate gift boxes for Genna',
			terms:
				'Prices valid 10 days. 50% advance, the rest on delivery. Private-label sleeve included.',
			validDays: 10,
			status: 'sent'
		},
		[
			{ sku: 'GFT-TRIO', qty: 120 },
			{ sku: 'GFT-HOL', qty: 80 },
			{ sku: 'SRV-LABEL', qty: 200, price: 0 }
		]
	);
	await proforma(
		tx,
		biz,
		{
			customer: RESORT,
			date: day(-1),
			location: HAWASSA,
			by: 'hawrep',
			reference: 'Holiday season, extra stock'
		},
		[
			{ sku: 'ESP-1KG', qty: 12 },
			{ sku: 'SIG-5KG', qty: 2 }
		]
	);

	// Shelf levels the reorder screen works from.
	await reorderRules(tx, biz, [
		['SIG-250G', WAREHOUSE, 240, 600],
		['YIR-250W', WAREHOUSE, 144, 360],
		['ESP-5KG', WAREHOUSE, 10, 30],
		['GUJ-250W', WAREHOUSE, 96, 288],
		['HAR-250G', WAREHOUSE, 96, 240],
		['DRP-YIR10', WAREHOUSE, 60, 300],
		['DRP-SIG10', WAREHOUSE, 60, 300],
		['SIG-250G', BOLE, 12, 32],
		['YIR-250W', BOLE, 8, 24],
		['GFT-TRIO', BOLE, 4, 12],
		['SID-250G', HAWASSA, 48, 144],
		['SIG-250G', HAWASSA, 72, 192]
	]);

	// Controls Mekdes turned on lately: big write-offs, counts and orders need a second person.
	await tx
		.update(organization)
		.set({ approveAdjustmentsOver: 5_000, approveCountsOver: 10_000, approveOrdersOver: 400_000 })
		.where(eq(organization.id, biz.orgId));
	{
		const shelf = await stockAt(WAREHOUSE, day(0));
		if (have(shelf, 'SIG-500G') >= 24) {
			await document(
				tx,
				biz,
				{
					type: 'adjustment',
					date: day(0),
					from: WAREHOUSE,
					reason: 'damage',
					note: 'Forklift tines went through two cartons while stacking.',
					by: 'store',
					awaitApproval: true
				},
				[{ sku: 'SIG-500G', qty: -24 }]
			);
		}
	}

	// The Hawassa depot's count is under way.
	await stockTake(
		tx,
		biz,
		{
			location: HAWASSA,
			date: day(0),
			by: 'hawstore',
			note: 'Year-end count',
			open: true,
			countedShare: 0.4
		},
		[]
	);

	// Today: Hanna's till is open at Bole.
	{
		const shelf = await stockAt(BOLE, day(0));
		await tillShift(
			tx,
			biz,
			{ by: 'cashier', location: BOLE, float: 2000, date: day(0), open: true },
			[walkIn(shelf, 0), walkIn(shelf, 0), walkIn(shelf, 0), walkIn(shelf, 0)].filter(
				(s): s is TillSale => !!s
			)
		);
	}

	return biz;
}

function addDays(date: string, n: number) {
	const d = new Date(`${date}T12:00:00Z`);
	d.setUTCDate(d.getUTCDate() + n);
	return d.toISOString().slice(0, 10);
}
