/**
 * Yoni Mobile: a phone and accessories shop at Bole Medhanialem with a second shop at Megenagna.
 * Shows: phones sold by IMEI at the till with a case, a screen protector and the fitting; covers in
 * colours (variants); starter packs sold as kits; air-freighted iPhones and a sea-freight box of
 * covers from Shenzhen, both in dollars with their landed costs; weekly restocking of the two shop
 * floors; a reseller price list; a courier company buying phones for its riders on credit; a
 * damaged phone written off; returns both ways; and two months of daily till shifts.
 *
 * Unlike the other demo stores, every account gets its own password. They are made up when the
 * business is built and handed back in `yoniAccounts`, for the seed to write to a local file.
 */
import { randomInt } from 'node:crypto';
import {
	addBranch,
	addCategories,
	addCustomers,
	addItems,
	addLocations,
	addPriceList,
	addSuppliers,
	addUser,
	assignPriceList,
	createBusiness,
	day,
	document,
	money,
	proforma,
	purchaseOrderSeed,
	receiveOrder,
	reorderRules,
	returnGoods,
	stockTake,
	salesTeam,
	tillShift,
	type Business,
	type ItemSpec,
	type LineSpec,
	type TillSale
} from './helpers';
import type { Tx } from '$lib/server/stock/post';

export const YONI = 'Yoni Mobile';
export const YONI_OWNER = 'yoni@yonimobile.example.com';

/** Who can sign in, filled in when the business is built. */
export const yoniAccounts: {
	name: string;
	email: string;
	role: string;
	branch: string;
	title: string;
	password: string;
}[] = [];

const serial = { trackSerials: true } as const;

const ITEMS: ItemSpec[] = [
	// ── Phones: every one tracked by IMEI ────────────────────────────────────────────────────
	{
		sku: 'PH-IP15',
		name: 'iPhone 15, 128 GB',
		category: 'Phones',
		unit: 'Piece',
		price: 145_000,
		reorder: 2,
		warranty: 12,
		description: 'Serial number = IMEI 1.',
		flags: serial
	},
	{
		sku: 'PH-IP13',
		name: 'iPhone 13, 128 GB',
		category: 'Phones',
		unit: 'Piece',
		price: 88_000,
		reorder: 2,
		warranty: 12,
		description: 'Serial number = IMEI 1.',
		flags: serial
	},
	{
		sku: 'PH-SGS24',
		name: 'Samsung Galaxy S24, 256 GB',
		category: 'Phones',
		unit: 'Piece',
		price: 118_000,
		reorder: 1,
		warranty: 12,
		description: 'Serial number = IMEI 1.',
		flags: serial
	},
	{
		sku: 'PH-SGA25',
		name: 'Samsung Galaxy A25 5G, 128 GB',
		category: 'Phones',
		unit: 'Piece',
		price: 27_500,
		reorder: 4,
		warranty: 12,
		description: 'Serial number = IMEI 1.',
		flags: serial
	},
	{
		sku: 'PH-SGA15',
		name: 'Samsung Galaxy A15, 128 GB',
		category: 'Phones',
		unit: 'Piece',
		price: 19_500,
		reorder: 5,
		warranty: 12,
		description: 'Serial number = IMEI 1.',
		flags: serial
	},
	{
		sku: 'PH-TSP30',
		name: 'Tecno Spark 30, 128 GB',
		category: 'Phones',
		unit: 'Piece',
		price: 13_500,
		reorder: 8,
		warranty: 12,
		description: 'Serial number = IMEI 1.',
		flags: serial
	},
	{
		sku: 'PH-TCM30',
		name: 'Tecno Camon 30, 256 GB',
		category: 'Phones',
		unit: 'Piece',
		price: 22_500,
		reorder: 4,
		warranty: 12,
		description: 'Serial number = IMEI 1.',
		flags: serial
	},
	{
		sku: 'PH-INH40',
		name: 'Infinix Hot 40i, 128 GB',
		category: 'Phones',
		unit: 'Piece',
		price: 12_200,
		reorder: 8,
		warranty: 12,
		description: 'Serial number = IMEI 1.',
		flags: serial
	},
	{
		sku: 'PH-RN13',
		name: 'Xiaomi Redmi Note 13, 256 GB',
		category: 'Phones',
		unit: 'Piece',
		price: 24_500,
		reorder: 4,
		warranty: 12,
		description: 'Serial number = IMEI 1.',
		flags: serial
	},
	{
		sku: 'PH-NK105',
		name: 'Nokia 105 (feature phone, dual SIM)',
		category: 'Phones',
		unit: 'Piece',
		price: 1_550,
		reorder: 10,
		warranty: 6,
		description: 'Serial number = IMEI 1.',
		flags: serial
	},

	// ── Covers: one design in several colours is one item with variants ─────────────────────
	{
		sku: 'CASE-IP15-SIL',
		name: 'iPhone 15 silicone case, black',
		category: 'Phone covers',
		unit: 'Piece',
		price: 900,
		reorder: 10,
		barcodes: ['6297300100015']
	},
	{
		sku: 'CASE-IP15-SIL-BLU',
		name: 'iPhone 15 silicone case, storm blue',
		category: 'Phone covers',
		unit: 'Piece',
		price: 900,
		variantOf: 'CASE-IP15-SIL',
		variant: 'Storm blue'
	},
	{
		sku: 'CASE-IP15-SIL-PNK',
		name: 'iPhone 15 silicone case, light pink',
		category: 'Phone covers',
		unit: 'Piece',
		price: 900,
		variantOf: 'CASE-IP15-SIL',
		variant: 'Light pink'
	},
	{
		sku: 'CASE-IP13-CLR',
		name: 'iPhone 13 clear MagSafe case',
		category: 'Phone covers',
		unit: 'Piece',
		price: 750,
		reorder: 8,
		barcodes: ['6297300100022']
	},
	{
		sku: 'CASE-A15-BOOK',
		name: 'Galaxy A15 flip book cover, black',
		category: 'Phone covers',
		unit: 'Piece',
		price: 550,
		reorder: 10
	},
	{
		sku: 'CASE-A15-BOOK-BRN',
		name: 'Galaxy A15 flip book cover, brown',
		category: 'Phone covers',
		unit: 'Piece',
		price: 550,
		variantOf: 'CASE-A15-BOOK',
		variant: 'Brown'
	},
	{
		sku: 'CASE-A25-ARM',
		name: 'Galaxy A25 armor case with kickstand',
		category: 'Phone covers',
		unit: 'Piece',
		price: 650,
		reorder: 8
	},
	{
		sku: 'CASE-TSP30',
		name: 'Tecno Spark 30 soft TPU cover',
		category: 'Phone covers',
		unit: 'Piece',
		price: 350,
		reorder: 15
	},
	{
		sku: 'CASE-RN13',
		name: 'Redmi Note 13 shockproof case',
		category: 'Phone covers',
		unit: 'Piece',
		price: 450,
		reorder: 8
	},

	// ── Screen protectors: bought by the pack, sold by the piece ────────────────────────────
	{
		sku: 'SP-IP15',
		name: 'iPhone 15 tempered glass',
		category: 'Screen protectors',
		unit: 'Piece',
		packs: [['Pack', 10]],
		price: 400,
		reorder: 15,
		barcodes: ['6297300100039']
	},
	{
		sku: 'SP-A15',
		name: 'Galaxy A15 tempered glass',
		category: 'Screen protectors',
		unit: 'Piece',
		packs: [['Pack', 10]],
		price: 250,
		reorder: 15
	},
	{
		sku: 'SP-UNI',
		name: 'Full-glue tempered glass, 6.5–6.8" (Tecno, Infinix, Redmi)',
		category: 'Screen protectors',
		unit: 'Piece',
		packs: [['Pack', 20]],
		price: 200,
		reorder: 30
	},
	{
		sku: 'SP-PRV',
		name: 'Privacy tempered glass, 6.1–6.7"',
		category: 'Screen protectors',
		unit: 'Piece',
		price: 450,
		reorder: 10
	},

	// ── Chargers and cables ─────────────────────────────────────────────────────────────────
	{
		sku: 'CHG-APL20',
		name: 'Apple 20 W USB-C power adapter',
		category: 'Chargers',
		unit: 'Piece',
		price: 2_800,
		reorder: 8,
		warranty: 6,
		barcodes: ['6297300100046']
	},
	{
		sku: 'CHG-SAM25',
		name: 'Samsung 25 W Super Fast charger',
		category: 'Chargers',
		unit: 'Piece',
		price: 1_900,
		reorder: 10,
		warranty: 6
	},
	{
		sku: 'CHG-ANK30',
		name: 'Anker Nano 30 W USB-C charger',
		category: 'Chargers',
		unit: 'Piece',
		price: 2_400,
		reorder: 6,
		warranty: 12
	},
	{
		sku: 'CHG-CAR',
		name: 'Oraimo dual-port car charger',
		category: 'Chargers',
		unit: 'Piece',
		price: 850,
		reorder: 6
	},
	{
		sku: 'CBL-C2L',
		name: 'Apple USB-C to Lightning cable, 1 m',
		category: 'Cables',
		unit: 'Piece',
		price: 1_500,
		reorder: 10
	},
	{
		sku: 'CBL-C2C',
		name: 'Oraimo USB-C to USB-C cable, 1 m',
		category: 'Cables',
		unit: 'Piece',
		packs: [['Box', 20]],
		price: 450,
		reorder: 20,
		barcodes: ['6297300100053']
	},
	{
		sku: 'CBL-MICRO',
		name: 'Micro-USB cable, 1 m',
		category: 'Cables',
		unit: 'Piece',
		packs: [['Box', 50]],
		price: 200,
		reorder: 20
	},

	// ── Power, audio, watches, memory ───────────────────────────────────────────────────────
	{
		sku: 'PB-ORA10',
		name: 'Oraimo Traveler power bank, 10,000 mAh',
		category: 'Power banks',
		unit: 'Piece',
		price: 1_800,
		reorder: 10,
		warranty: 6
	},
	{
		sku: 'PB-ANK20',
		name: 'Anker PowerCore power bank, 20,000 mAh',
		category: 'Power banks',
		unit: 'Piece',
		price: 4_200,
		reorder: 4,
		warranty: 12
	},
	{
		sku: 'AUD-APP2',
		name: 'Apple AirPods Pro (2nd generation)',
		category: 'Audio',
		unit: 'Piece',
		price: 32_000,
		reorder: 2,
		warranty: 12,
		flags: serial
	},
	{
		sku: 'AUD-ORAFP',
		name: 'Oraimo FreePods 4 earbuds',
		category: 'Audio',
		unit: 'Piece',
		price: 2_700,
		reorder: 8,
		warranty: 6
	},
	{
		sku: 'AUD-JBL110',
		name: 'JBL Tune 110 wired earphones',
		category: 'Audio',
		unit: 'Piece',
		price: 650,
		reorder: 15
	},
	{
		sku: 'AUD-JBLGO3',
		name: 'JBL Go 3 Bluetooth speaker',
		category: 'Audio',
		unit: 'Piece',
		price: 3_800,
		reorder: 3,
		warranty: 6
	},
	{
		sku: 'SW-ORAW2',
		name: 'Oraimo Watch 2 smart watch',
		category: 'Smart watches',
		unit: 'Piece',
		price: 3_200,
		reorder: 5,
		warranty: 6
	},
	{
		sku: 'SW-GW6',
		name: 'Samsung Galaxy Watch 6, 40 mm',
		category: 'Smart watches',
		unit: 'Piece',
		price: 28_000,
		reorder: 1,
		warranty: 12,
		flags: serial
	},
	{
		sku: 'MEM-SD64',
		name: 'SanDisk Ultra microSD, 64 GB',
		category: 'Memory cards',
		unit: 'Piece',
		packs: [['Box', 10]],
		price: 650,
		reorder: 10
	},
	{
		sku: 'MEM-SD128',
		name: 'SanDisk Ultra microSD, 128 GB',
		category: 'Memory cards',
		unit: 'Piece',
		price: 1_100,
		reorder: 6
	},

	// ── Services: rung up at the till, nothing leaves the shelf ─────────────────────────────
	{
		sku: 'SRV-FIT',
		name: 'Screen protector fitting',
		category: 'Repairs & services',
		unit: 'Piece',
		price: 100,
		flags: { stockTracked: false, purchasable: false }
	},
	{
		sku: 'SRV-SETUP',
		name: 'New phone setup and data transfer',
		category: 'Repairs & services',
		unit: 'Piece',
		price: 500,
		flags: { stockTracked: false, purchasable: false }
	},
	{
		sku: 'SRV-SCREEN',
		name: 'Screen replacement labour (parts extra)',
		category: 'Repairs & services',
		unit: 'Piece',
		price: 1_500,
		flags: { stockTracked: false, purchasable: false }
	},

	// ── Starter packs: one line at the till, the parts leave the shelf ───────────────────────
	{
		sku: 'KIT-IP15',
		name: 'iPhone 15 starter pack: silicone case, tempered glass, 20 W adapter',
		category: 'Starter packs',
		unit: 'Piece',
		price: 3_700,
		kit: [
			['CASE-IP15-SIL', 1],
			['SP-IP15', 1],
			['CHG-APL20', 1]
		],
		flags: { purchasable: false }
	},
	{
		sku: 'KIT-A15',
		name: 'Galaxy A15 starter pack: book cover, tempered glass, 25 W charger',
		category: 'Starter packs',
		unit: 'Piece',
		price: 2_450,
		kit: [
			['CASE-A15-BOOK', 1],
			['SP-A15', 1],
			['CHG-SAM25', 1]
		],
		flags: { purchasable: false }
	}
];

const GULF = 'Gulf Mobile Trading LLC, Dubai';
const ADDIS = 'Addis Mobile Distribution PLC';
const SHENZHEN = 'Shenzhen Goldstar Accessories Co., Ltd';
const MERKATO = 'Merkato Mobile Accessories Wholesale';

/** Where each item normally comes from. Services and starter packs have none. */
const MAIN_SUPPLIER: Record<string, string | undefined> = {
	'PH-IP15': GULF,
	'PH-IP13': GULF,
	'AUD-APP2': GULF,
	'CHG-APL20': GULF,
	'CBL-C2L': GULF,
	'PH-SGS24': ADDIS,
	'PH-SGA25': ADDIS,
	'PH-SGA15': ADDIS,
	'PH-TSP30': ADDIS,
	'PH-TCM30': ADDIS,
	'PH-INH40': ADDIS,
	'PH-RN13': ADDIS,
	'PH-NK105': ADDIS,
	'CHG-SAM25': ADDIS,
	'SW-GW6': ADDIS,
	'CASE-IP15-SIL': SHENZHEN,
	'CASE-IP15-SIL-BLU': SHENZHEN,
	'CASE-IP15-SIL-PNK': SHENZHEN,
	'CASE-IP13-CLR': SHENZHEN,
	'CASE-A15-BOOK': SHENZHEN,
	'CASE-A15-BOOK-BRN': SHENZHEN,
	'CASE-A25-ARM': SHENZHEN,
	'CASE-TSP30': SHENZHEN,
	'CASE-RN13': SHENZHEN,
	'SP-IP15': SHENZHEN,
	'SP-A15': SHENZHEN,
	'SP-UNI': SHENZHEN,
	'SP-PRV': SHENZHEN,
	'CBL-C2C': SHENZHEN,
	'CBL-MICRO': SHENZHEN,
	'CHG-ANK30': MERKATO,
	'CHG-CAR': MERKATO,
	'PB-ORA10': MERKATO,
	'PB-ANK20': MERKATO,
	'AUD-ORAFP': MERKATO,
	'AUD-JBL110': MERKATO,
	'AUD-JBLGO3': MERKATO,
	'SW-ORAW2': MERKATO,
	'MEM-SD64': MERKATO,
	'MEM-SD128': MERKATO
};

/** IMEI / serial prefixes, padded to 15 digits for phones. */
const SERIAL_PREFIX: Record<string, [string, number]> = {
	'PH-IP15': ['3530960412', 5],
	'PH-IP13': ['3527140918', 5],
	'PH-SGS24': ['3509870233', 5],
	'PH-SGA25': ['3512450871', 5],
	'PH-SGA15': ['3569870412', 5],
	'PH-TSP30': ['3548310227', 5],
	'PH-TCM30': ['3548310391', 5],
	'PH-INH40': ['3577020164', 5],
	'PH-RN13': ['8642170530', 5],
	'PH-NK105': ['3567440019', 5],
	'AUD-APP2': ['GX7HQ2', 4],
	'SW-GW6': ['R9WT40', 4]
};

const BACK = 'Bole Back Store';
const BOLE = 'Bole Shop Floor';
const MEG_STORE = 'Megenagna Store';
const MEG = 'Megenagna Shop Floor';

/** What a phone buyer is offered with it: the matching covers and glass. */
const GOES_WITH: Record<string, { cases: string[]; glass: string }> = {
	'PH-IP15': {
		cases: ['CASE-IP15-SIL', 'CASE-IP15-SIL-BLU', 'CASE-IP15-SIL-PNK'],
		glass: 'SP-IP15'
	},
	'PH-IP13': { cases: ['CASE-IP13-CLR'], glass: 'SP-PRV' },
	'PH-SGS24': { cases: [], glass: 'SP-PRV' },
	'PH-SGA25': { cases: ['CASE-A25-ARM'], glass: 'SP-UNI' },
	'PH-SGA15': { cases: ['CASE-A15-BOOK', 'CASE-A15-BOOK-BRN'], glass: 'SP-A15' },
	'PH-TSP30': { cases: ['CASE-TSP30'], glass: 'SP-UNI' },
	'PH-TCM30': { cases: [], glass: 'SP-UNI' },
	'PH-INH40': { cases: [], glass: 'SP-UNI' },
	'PH-RN13': { cases: ['CASE-RN13'], glass: 'SP-UNI' },
	'PH-NK105': { cases: [], glass: '' }
};

/** How often each phone sells, relative to the others. */
const PHONE_WEIGHT: Record<string, number> = {
	'PH-IP15': 2,
	'PH-IP13': 2,
	'PH-SGS24': 1,
	'PH-SGA25': 3,
	'PH-SGA15': 5,
	'PH-TSP30': 7,
	'PH-TCM30': 3,
	'PH-INH40': 6,
	'PH-RN13': 3,
	'PH-NK105': 5
};

/** Accessories bought on their own, with how often. */
const ACCESSORY_WEIGHT: Record<string, number> = {
	'SP-UNI': 10,
	'SP-A15': 5,
	'SP-IP15': 4,
	'SP-PRV': 3,
	'CASE-TSP30': 6,
	'CASE-A15-BOOK': 3,
	'CASE-A15-BOOK-BRN': 2,
	'CASE-IP15-SIL': 3,
	'CASE-IP15-SIL-BLU': 2,
	'CASE-IP15-SIL-PNK': 2,
	'CASE-IP13-CLR': 3,
	'CASE-A25-ARM': 2,
	'CASE-RN13': 2,
	'CBL-C2C': 8,
	'CBL-MICRO': 6,
	'CBL-C2L': 3,
	'CHG-SAM25': 4,
	'CHG-APL20': 3,
	'CHG-ANK30': 2,
	'CHG-CAR': 2,
	'PB-ORA10': 4,
	'PB-ANK20': 1,
	'AUD-JBL110': 6,
	'AUD-ORAFP': 4,
	'AUD-JBLGO3': 1,
	'AUD-APP2': 1,
	'SW-ORAW2': 2,
	'SW-GW6': 1,
	'MEM-SD64': 4,
	'MEM-SD128': 2
};

/** What each shop floor keeps, by base unit; topped up weekly from its branch store. */
const SHELF: Record<string, number> = {
	'PH-IP15': 2,
	'PH-IP13': 2,
	'PH-SGS24': 1,
	'PH-SGA25': 3,
	'PH-SGA15': 5,
	'PH-TSP30': 7,
	'PH-TCM30': 3,
	'PH-INH40': 6,
	'PH-RN13': 3,
	'PH-NK105': 6,
	'AUD-APP2': 1,
	'SW-GW6': 1,
	'CASE-IP15-SIL': 6,
	'CASE-IP15-SIL-BLU': 4,
	'CASE-IP15-SIL-PNK': 4,
	'CASE-IP13-CLR': 5,
	'CASE-A15-BOOK': 6,
	'CASE-A15-BOOK-BRN': 4,
	'CASE-A25-ARM': 5,
	'CASE-TSP30': 10,
	'CASE-RN13': 5,
	'SP-IP15': 10,
	'SP-A15': 12,
	'SP-UNI': 25,
	'SP-PRV': 6,
	'CHG-APL20': 6,
	'CHG-SAM25': 8,
	'CHG-ANK30': 4,
	'CHG-CAR': 4,
	'CBL-C2L': 6,
	'CBL-C2C': 15,
	'CBL-MICRO': 15,
	'PB-ORA10': 6,
	'PB-ANK20': 2,
	'AUD-ORAFP': 5,
	'AUD-JBL110': 10,
	'AUD-JBLGO3': 2,
	'SW-ORAW2': 3,
	'MEM-SD64': 8,
	'MEM-SD128': 4
};

/** Base units in each pack, for keeping count. */
const PACK_SIZE = new Map(
	ITEMS.flatMap((i) => (i.packs ?? []).map(([unit, n]) => [`${i.sku}:${unit}`, n] as const))
);
const KITS = new Map(ITEMS.filter((i) => i.kit).map((i) => [i.sku, i.kit!]));
/** Services: rung up, never counted. */
const UNSTOCKED = new Set(ITEMS.filter((i) => i.flags?.stockTracked === false).map((i) => i.sku));

/** Readable but not guessable: Bole-Falcon-4821. */
const WORDS = [
	'Amber',
	'Bole',
	'Cedar',
	'Coral',
	'Delta',
	'Ember',
	'Falcon',
	'Garnet',
	'Harbor',
	'Indigo',
	'Jasper',
	'Lotus',
	'Maple',
	'Nile',
	'Onyx',
	'Piassa',
	'Quartz',
	'Raven',
	'Sable',
	'Tana',
	'Topaz',
	'Violet',
	'Willow',
	'Zebra',
	'Summit',
	'Copper',
	'Meadow',
	'Silver'
];
function makePassword() {
	const a = WORDS[randomInt(WORDS.length)];
	let b = WORDS[randomInt(WORDS.length)];
	while (b === a) b = WORDS[randomInt(WORDS.length)];
	return `${a}-${b}-${randomInt(1000, 10000)}`;
}

/** The same "random" sales on every run, so the demo reads the same each time it is rebuilt. */
function seeded(seed: number) {
	let s = seed >>> 0;
	return () => {
		s = (s + 0x6d2b79f5) >>> 0;
		let t = s;
		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export async function seedYoni(tx: Tx): Promise<Business> {
	yoniAccounts.length = 0;

	const biz = await createBusiness(tx, {
		name: YONI,
		tin: '0078123456',
		phone: '+251 911 234 567',
		address: 'Bole Medhanialem, Addis Ababa',
		main: {
			name: 'Bole Medhanialem',
			code: 'BOL',
			address: 'Bole Medhanialem, Morning Star Mall, ground floor',
			phone: '+251 911 234 567',
			store: BACK
		},
		// VAT-registered; values stock first-in-first-out because phone prices follow the dollar;
		// holds stock for accepted proformas; cashiers may give up to 5% off.
		// A phone shop's features, as the setup questions would suggest them: no batches or expiry,
		// no requisitions, and none of the item details a phone shop never fills in.
		settings: {
			vatRegistered: true,
			costingMethod: 'fifo',
			reserveStock: true,
			maxDiscountPercent: 5,
			features: {
				// Brokers (ደላላ) bring buyers in; they and the cashiers earn a commission.
				commissions: true,
				lots: false,
				requisitions: false,
				itemTax: false,
				rentals: false,
				medicines: false,
				storage: false,
				weights: false,
				supplies: false
			},
			itemDefaults: { trackSerials: true }
		}
	});
	await addBranch(tx, biz, {
		name: 'Megenagna',
		code: 'MEG',
		address: 'Megenagna, Zefmesh Grand Mall, 1st floor',
		phone: '+251 930 118 822'
	});
	await addLocations(tx, biz, [
		{ branch: 'BOL', name: BOLE, kind: 'sales' },
		{ branch: 'MEG', name: MEG_STORE, kind: 'storage' },
		{ branch: 'MEG', name: MEG, kind: 'sales' }
	]);
	await addCategories(tx, biz, [
		{ name: 'Phones', nameAm: 'ስልኮች' },
		{ name: 'Phone covers', nameAm: 'የስልክ ሽፋኖች' },
		{ name: 'Screen protectors', nameAm: 'የስክሪን መከላከያ' },
		{ name: 'Chargers', nameAm: 'ቻርጀሮች' },
		{ name: 'Cables', nameAm: 'ኬብሎች' },
		{ name: 'Power banks', nameAm: 'ፓወር ባንክ' },
		{ name: 'Audio', nameAm: 'የጆሮ ማዳመጫ እና ስፒከር' },
		{ name: 'Smart watches', nameAm: 'ስማርት ሰዓት' },
		{ name: 'Memory cards', nameAm: 'ሚሞሪ ካርድ' },
		{ name: 'Starter packs', nameAm: 'የጥቅል ሽያጭ' },
		{ name: 'Repairs & services', nameAm: 'ጥገና እና አገልግሎት' }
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
			name: 'Yonatan Alemu',
			email: YONI_OWNER,
			role: 'Owner',
			branch: 'BOL',
			title: 'Owner: everything, both shops'
		},
		{
			key: 'manager',
			name: 'Rahel Mekonnen',
			email: 'rahel@yonimobile.example.com',
			role: 'Manager',
			branch: 'BOL',
			title: 'Shop manager: buying, pricing, approvals, reports'
		},
		{
			key: 'store',
			name: 'Henok Girma',
			email: 'henok@yonimobile.example.com',
			role: 'Storekeeper',
			branch: 'BOL',
			title: 'Storekeeper: receives deliveries, restocks both shops'
		},
		{
			key: 'megstore',
			name: 'Eden Abebe',
			email: 'eden@yonimobile.example.com',
			role: 'Storekeeper',
			branch: 'MEG',
			only: ['MEG'],
			title: 'Megenagna storekeeper: counts and receives at Megenagna only'
		},
		{
			key: 'cashier',
			name: 'Mahlet Tadesse',
			email: 'mahlet@yonimobile.example.com',
			role: 'Cashier',
			branch: 'BOL',
			only: ['BOL'],
			title: 'Cashier at Bole: the till'
		},
		{
			key: 'megcashier',
			name: 'Nathnael Bekele',
			email: 'nati@yonimobile.example.com',
			role: 'Cashier',
			branch: 'MEG',
			only: ['MEG'],
			title: 'Cashier at Megenagna: the till'
		},
		{
			key: 'clerk',
			name: 'Bereket Hailu',
			email: 'bereket@yonimobile.example.com',
			role: 'Clerk',
			branch: 'BOL',
			title: 'Office clerk: drafts receipts, orders and payments'
		},
		{
			key: 'viewer',
			name: 'Tsion Wolde',
			email: 'tsion@yonimobile.example.com',
			role: 'Viewer',
			branch: 'BOL',
			title: 'Accountant: reads everything, changes nothing'
		}
	];
	const branchName: Record<string, string> = { BOL: 'Bole Medhanialem', MEG: 'Megenagna' };
	for (const s of staff) {
		const password = makePassword();
		await addUser(tx, biz, { ...s, password });
		yoniAccounts.push({
			name: s.name,
			email: s.email,
			role: s.role,
			branch: s.only ? branchName[s.only[0]] : 'Both shops',
			title: s.title,
			password
		});
	}

	await addSuppliers(
		tx,
		biz,
		[
			{
				name: GULF,
				phone: '+971 4 226 9104',
				email: 'orders@gulfmobile.example.com',
				address: 'Al Murar, Deira, Dubai, UAE',
				contactPerson: 'Mr. Faisal',
				leadTimeDays: 10
			},
			{
				name: ADDIS,
				phone: '+251 11 618 4400',
				email: 'sales@addismobile.example.com',
				address: 'Bole Road, Addis Ababa',
				tin: '0034558812',
				contactPerson: 'Ato Dawit',
				vatRegistered: true,
				leadTimeDays: 2
			},
			{
				name: SHENZHEN,
				phone: '+86 755 8321 0099',
				email: 'export@goldstar.example.com',
				address: 'Huaqiangbei, Futian, Shenzhen, China',
				contactPerson: 'Ms. Lily Chen',
				leadTimeDays: 35
			},
			{
				name: MERKATO,
				phone: '+251 911 556 778',
				address: 'Merkato, Anwar Mosque area, Addis Ababa',
				contactPerson: 'Ato Kedir',
				leadTimeDays: 1
			}
		],
		biz.users.get('owner')!
	);

	await addCustomers(
		tx,
		biz,
		[
			{
				name: 'Habesha Express Courier PLC',
				phone: '+251 11 667 3030',
				email: 'procurement@habeshaexpress.example.com',
				tin: '0056781234',
				address: 'Kazanchis, Addis Ababa',
				note: 'Buys phones for its riders; pays by transfer within 30 days',
				creditLimit: 400_000,
				creditDays: 30,
				withholdsTax: true
			},
			{
				name: 'Selam Tour & Travel',
				phone: '+251 11 552 1188',
				tin: '0045127789',
				address: 'Bole, Addis Ababa',
				creditLimit: 150_000,
				creditDays: 15
			},
			{
				name: 'Abel Mobile Shop, Adama',
				phone: '+251 922 410 375',
				address: 'Adama, Posta Bet',
				note: 'Reseller; collects by bus every two weeks',
				creditLimit: 80_000,
				creditDays: 14
			},
			{
				name: 'Dagim Phone Repair',
				phone: '+251 913 772 640',
				address: 'Bole Michael, Addis Ababa',
				note: 'Fits our glass and covers in his repair shop',
				creditLimit: 20_000,
				creditDays: 7
			},
			{
				name: 'Meseret Alemayehu',
				phone: '+251 911 402 515',
				note: 'Regular; upgrades every year',
				creditLimit: 0
			},
			{ name: 'Ethio Bright Academy', note: 'Asked for a proforma on 12 phones for teachers' }
		],
		biz.users.get('owner')!
	);

	await addItems(
		tx,
		biz,
		ITEMS.map((i) => ({ ...i, supplier: MAIN_SUPPLIER[i.sku] })),
		biz.users.get('owner')!
	);

	const resellers = await addPriceList(
		tx,
		biz,
		'Resellers',
		[
			{ sku: 'SP-UNI', price: 130 },
			{ sku: 'SP-UNI', unit: 'Pack', price: 2_400 },
			{ sku: 'SP-A15', price: 170 },
			{ sku: 'SP-IP15', price: 280 },
			{ sku: 'CASE-TSP30', price: 240 },
			{ sku: 'CASE-A15-BOOK', price: 380 },
			{ sku: 'CBL-C2C', price: 320 },
			{ sku: 'CBL-MICRO', price: 130 },
			{ sku: 'AUD-JBL110', price: 480 },
			{ sku: 'PH-TSP30', price: 12_800 },
			{ sku: 'PH-INH40', price: 11_500 },
			{ sku: 'PH-NK105', price: 1_400 }
		],
		biz.users.get('owner')!
	);
	await assignPriceList(tx, biz, resellers, ['Abel Mobile Shop, Adama', 'Dagim Phone Repair']);

	// ── Keeping count, so every sale and transfer takes what is really there ────────────────
	const onHand = new Map<string, Map<string, { qty: number; serials: string[] }>>();
	const slot = (loc: string, sku: string) => {
		let shelf = onHand.get(loc);
		if (!shelf) onHand.set(loc, (shelf = new Map()));
		let s = shelf.get(sku);
		if (!s) shelf.set(sku, (s = { qty: 0, serials: [] }));
		return s;
	};
	const qtyAt = (loc: string, sku: string): number => {
		if (UNSTOCKED.has(sku)) return Infinity;
		const kit = KITS.get(sku);
		if (kit) return Math.min(...kit.map(([part, n]) => Math.floor(slot(loc, part).qty / n)));
		return slot(loc, sku).qty;
	};
	const tracked = (sku: string) => sku in SERIAL_PREFIX;
	const nextSerial = new Map<string, number>();
	const newSerials = (sku: string, n: number) => {
		const [prefix, width] = SERIAL_PREFIX[sku];
		const start = nextSerial.get(sku) ?? 1;
		nextSerial.set(sku, start + n);
		return Array.from(
			{ length: n },
			(_, i) => `${prefix}${String(start + i).padStart(width, '0')}`
		);
	};
	/** Takes `n` units off a location's count; for tracked items, the oldest serials. */
	const take = (loc: string, sku: string, n: number): string[] | undefined => {
		if (UNSTOCKED.has(sku)) return undefined;
		const kit = KITS.get(sku);
		if (kit) {
			for (const [part, per] of kit) take(loc, part, n * per);
			return undefined;
		}
		const s = slot(loc, sku);
		if (s.qty < n) throw new Error(`${YONI}: only ${s.qty} of ${sku} at ${loc}, wanted ${n}`);
		s.qty -= n;
		return tracked(sku) ? s.serials.splice(0, n) : undefined;
	};
	const put = (loc: string, sku: string, n: number, serials?: string[]) => {
		const s = slot(loc, sku);
		s.qty += n;
		if (serials) s.serials.push(...serials);
	};

	type Head = Omit<Parameters<typeof document>[2], 'type'>;
	type In = { sku: string; qty: number; unit?: string; cost?: number; foreignCost?: number };
	/** A delivery: tracked items get fresh serials; the count goes up at `to`. */
	const receive = async (head: Head, lines: In[]) => {
		const specs: LineSpec[] = lines.map((l) => {
			const base = l.qty * (l.unit ? (PACK_SIZE.get(`${l.sku}:${l.unit}`) ?? 1) : 1);
			const serials = tracked(l.sku) ? newSerials(l.sku, base) : undefined;
			if (!head.draft) put(head.to!, l.sku, base, serials);
			return { ...l, serials };
		});
		return document(tx, biz, { type: 'receipt', ...head }, specs);
	};
	/** Moves stock between locations, taking what is there; posted unless `draft`. */
	const move = async (head: Head, lines: [string, number][]) => {
		const specs: LineSpec[] = [];
		for (const [sku, n] of lines) {
			if (n <= 0) continue;
			const serials = take(head.from!, sku, n);
			if (!head.onTheRoad) put(head.to!, sku, n, serials);
			specs.push({ sku, qty: n, serials });
		}
		if (!specs.length) return null;
		return document(tx, biz, { type: 'transfer', ...head }, specs);
	};
	/**
	 * A sale or write-off out of one location, by base units — cut down to what is there, since
	 * the tills before it decide what is left.
	 */
	const out = async (
		head: Parameters<typeof document>[2],
		lines: { sku: string; qty: number; price?: number }[]
	) => {
		const specs: LineSpec[] = [];
		for (const l of lines) {
			const qty = Math.min(l.qty, qtyAt(head.from!, l.sku));
			if (qty <= 0) continue;
			const serials = take(head.from!, l.sku, qty);
			specs.push({ ...l, qty: head.type === 'adjustment' ? -qty : qty, serials });
		}
		return document(tx, biz, head, specs);
	};

	/** Brings `to` up to its shelf level (times `scale`) from `from`, as far as `from` has it. */
	const restock = async (
		date: string,
		from: string,
		to: string,
		by: string,
		scale = 1,
		extra: Partial<Head> = {}
	) => {
		const lines: [string, number][] = [];
		for (const [sku, level] of Object.entries(SHELF)) {
			const want = Math.ceil(level * scale);
			const have = qtyAt(to, sku);
			if (have > want / 2) continue;
			const n = Math.min(want - have, qtyAt(from, sku));
			if (n > 0) lines.push([sku, n]);
		}
		return move({ date, from, to, by, ...extra }, lines);
	};

	// ── Opening deliveries, 10 weeks ago ────────────────────────────────────────────────────
	const grnAddis = await receive(
		{
			date: day(-72),
			to: BACK,
			supplier: ADDIS,
			reference: 'AMD-INV-11820',
			by: 'store'
		},
		[
			{ sku: 'PH-SGS24', qty: 4, cost: 98_000 },
			{ sku: 'PH-SGA25', qty: 16, cost: 22_800 },
			{ sku: 'PH-SGA15', qty: 30, cost: 16_200 },
			{ sku: 'PH-TSP30', qty: 50, cost: 11_000 },
			{ sku: 'PH-TCM30', qty: 14, cost: 18_600 },
			{ sku: 'PH-INH40', qty: 40, cost: 9_900 },
			{ sku: 'PH-RN13', qty: 15, cost: 20_300 },
			{ sku: 'PH-NK105', qty: 40, cost: 1_150 },
			{ sku: 'CHG-SAM25', qty: 40, cost: 1_350 },
			{ sku: 'SW-GW6', qty: 4, cost: 22_500 }
		]
	);
	const grnDubai = await receive(
		{
			date: day(-71),
			to: BACK,
			supplier: GULF,
			reference: 'GMT-INV-2291 / AWB 176-4410 8872',
			currency: 'USD',
			rate: 156.4,
			landed: [
				{ kind: 'freight', amount: 14_500, description: 'Air freight Dubai–Addis' },
				{ kind: 'duty', amount: 182_000, description: 'Customs duty, excise and surtax' },
				{ kind: 'clearing', amount: 6_000, method: 'quantity', description: 'Clearing agent' }
			],
			note: 'Hand-carried cartons cleared at Bole airport cargo.',
			by: 'owner'
		},
		[
			{ sku: 'PH-IP15', qty: 8, foreignCost: 715 },
			{ sku: 'PH-IP13', qty: 8, foreignCost: 452 },
			{ sku: 'AUD-APP2', qty: 6, foreignCost: 168 },
			{ sku: 'CHG-APL20', qty: 30, foreignCost: 11.5 },
			{ sku: 'CBL-C2L', qty: 30, foreignCost: 7.5 }
		]
	);
	const grnShenzhen = await receive(
		{
			date: day(-70),
			to: BACK,
			supplier: SHENZHEN,
			reference: 'GS-PI-240918 / BL COSU6331045120',
			currency: 'USD',
			rate: 156.4,
			landed: [
				{
					kind: 'freight',
					amount: 9_800,
					description: 'Sea freight Shenzhen–Djibouti, rail to Addis'
				},
				{ kind: 'duty', amount: 41_000, description: 'Customs duty and surtax' },
				{ kind: 'clearing', amount: 3_500, method: 'quantity', description: 'Clearing agent' }
			],
			by: 'owner'
		},
		[
			{ sku: 'CASE-IP15-SIL', qty: 40, foreignCost: 1.2 },
			{ sku: 'CASE-IP15-SIL-BLU', qty: 25, foreignCost: 1.2 },
			{ sku: 'CASE-IP15-SIL-PNK', qty: 25, foreignCost: 1.2 },
			{ sku: 'CASE-IP13-CLR', qty: 40, foreignCost: 0.9 },
			{ sku: 'CASE-A15-BOOK', qty: 50, foreignCost: 0.8 },
			{ sku: 'CASE-A15-BOOK-BRN', qty: 30, foreignCost: 0.8 },
			{ sku: 'CASE-A25-ARM', qty: 40, foreignCost: 1 },
			{ sku: 'CASE-TSP30', qty: 80, foreignCost: 0.4 },
			{ sku: 'CASE-RN13', qty: 40, foreignCost: 0.6 },
			{ sku: 'SP-IP15', qty: 10, unit: 'Pack', foreignCost: 2.5 },
			{ sku: 'SP-A15', qty: 12, unit: 'Pack', foreignCost: 1.8 },
			{ sku: 'SP-UNI', qty: 12, unit: 'Pack', foreignCost: 2.6 },
			{ sku: 'SP-PRV', qty: 60, foreignCost: 0.7 },
			{ sku: 'CBL-C2C', qty: 6, unit: 'Box', foreignCost: 22 },
			{ sku: 'CBL-MICRO', qty: 3, unit: 'Box', foreignCost: 18 }
		]
	);
	const grnMerkato = await receive(
		{
			date: day(-70),
			to: BACK,
			supplier: MERKATO,
			reference: 'MMA-3307',
			by: 'store'
		},
		[
			{ sku: 'CHG-ANK30', qty: 20, cost: 1_700 },
			{ sku: 'CHG-CAR', qty: 30, cost: 520 },
			{ sku: 'PB-ORA10', qty: 40, cost: 1_250 },
			{ sku: 'PB-ANK20', qty: 12, cost: 3_100 },
			{ sku: 'AUD-ORAFP', qty: 35, cost: 1_900 },
			{ sku: 'AUD-JBL110', qty: 60, cost: 380 },
			{ sku: 'AUD-JBLGO3', qty: 12, cost: 2_700 },
			{ sku: 'SW-ORAW2', qty: 25, cost: 2_200 },
			{ sku: 'MEM-SD64', qty: 6, unit: 'Box', cost: 4_200 },
			{ sku: 'MEM-SD128', qty: 30, cost: 780 }
		]
	);

	// Stocking both shops: Megenagna's store first (on the company pickup), then the floors.
	await restock(day(-69), BACK, MEG_STORE, 'store', 2, {
		party: 'Company pickup',
		driver: 'Tamirat',
		plate: '3-A88213',
		receivedBy: 'megstore'
	});
	await restock(day(-69), BACK, BOLE, 'store');
	await restock(day(-69), MEG_STORE, MEG, 'megstore');

	// ── Two months of trading ───────────────────────────────────────────────────────────────
	const rand = seeded(2026);
	const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
	const weighted = (weights: Record<string, number>, ok: (sku: string) => boolean) => {
		const entries = Object.entries(weights).filter(([sku]) => ok(sku));
		const total = entries.reduce((s, [, w]) => s + w, 0);
		let r = rand() * total;
		for (const [sku, w] of entries) if ((r -= w) <= 0) return sku;
		return entries.at(-1)?.[0];
	};

	/** One customer at the counter: a phone with its extras, or accessories, or a service. */
	const aSale = (loc: string, ref: () => string): TillSale | null => {
		const r = rand();
		const lines: TillSale['lines'] = [];
		const add = (sku: string, qty = 1) => {
			if (qtyAt(loc, sku) < qty) return false;
			lines.push({ sku, qty, serials: take(loc, sku, qty) });
			return true;
		};

		let big = false;
		if (r < 0.3) {
			const phone = weighted(PHONE_WEIGHT, (s) => qtyAt(loc, s) > 0);
			if (!phone) return null;
			add(phone);
			big = PHONE_WEIGHT[phone] <= 3;
			const extras = GOES_WITH[phone];
			if (phone === 'PH-IP15' && rand() < 0.4 && add('KIT-IP15')) {
				// the starter pack has the case and glass in it
			} else if (phone === 'PH-SGA15' && rand() < 0.4 && add('KIT-A15')) {
				// likewise
			} else {
				if (extras.cases.length && rand() < 0.7) add(pick(extras.cases));
				if (extras.glass && rand() < 0.75 && add(extras.glass)) add('SRV-FIT');
			}
			if (rand() < 0.35) add('SRV-SETUP');
		} else if (r < 0.34) {
			add(rand() < 0.6 ? 'SRV-SCREEN' : 'SRV-SETUP');
		} else {
			const n = 1 + Math.floor(rand() * rand() * 3);
			for (let i = 0; i < n; i++) {
				const sku = weighted(
					ACCESSORY_WEIGHT,
					(s) => qtyAt(loc, s) > 0 && !lines.some((l) => l.sku === s)
				);
				if (!sku) break;
				const qty = sku.startsWith('CBL') && rand() < 0.2 ? 2 : 1;
				if (add(sku, Math.min(qty, qtyAt(loc, sku))) && sku.startsWith('SP-') && rand() < 0.6)
					add('SRV-FIT');
			}
		}
		if (!lines.length) return null;

		const m = rand();
		const pay: TillSale['pay'] = big
			? m < 0.45
				? [{ method: 'Telebirr', rest: true, reference: ref() }]
				: m < 0.8
					? [{ method: 'Bank transfer — CBE', rest: true, reference: ref() }]
					: [{ method: 'Cash', rest: true }]
			: m < 0.55
				? [{ method: 'Cash', rest: true }]
				: m < 0.88
					? [{ method: 'Telebirr', rest: true, reference: ref() }]
					: [{ method: 'CBE Birr', rest: true, reference: ref() }];
		return { lines, pay };
	};

	let refNo = 0;
	const ref = () => `CI${(817_000 + ++refNo * 37).toString(36).toUpperCase()}YM`;

	// Things that happened on particular days, run before that day's tills open.
	const events = new Map<number, () => Promise<unknown>>();
	const on = (d: number, run: () => Promise<unknown>) => {
		const before = events.get(d);
		events.set(d, before ? async () => (await before(), run()) : run);
	};

	let saleSelam = 0;

	// The courier company kits out ten riders on credit.
	on(-55, async () => {
		await out(
			{
				type: 'issue',
				date: day(-55),
				from: BACK,
				customer: 'Habesha Express Courier PLC',
				party: 'Fleet office, Kazanchis',
				reference: 'HEC PO 2025/118',
				note: 'Ten riders; covers and glass fitted at handover.',
				by: 'manager'
			},
			[
				{ sku: 'PH-TSP30', qty: 10 },
				{ sku: 'CASE-TSP30', qty: 10 },
				{ sku: 'SP-UNI', qty: 10 },
				{ sku: 'PB-ORA10', qty: 10 }
			]
		);
	});
	// The Adama reseller's first collection, at reseller prices, on two weeks' credit.
	on(-48, async () => {
		await out(
			{
				type: 'issue',
				date: day(-48),
				from: BACK,
				customer: 'Abel Mobile Shop, Adama',
				party: 'Collected by Abel at the Bole shop',
				reference: 'Bus waybill SB-2231',
				by: 'manager'
			},
			[
				{ sku: 'PH-INH40', qty: 4, price: 11_500 },
				{ sku: 'PH-NK105', qty: 6, price: 1_400 },
				{ sku: 'SP-UNI', qty: 40, price: 130 },
				{ sku: 'CASE-TSP30', qty: 15, price: 240 },
				{ sku: 'CBL-C2C', qty: 20, price: 320 }
			]
		);
	});
	// Second delivery from the distributor, and Merkato tops up the fast movers.
	on(-44, async () => {
		const grn = await receive(
			{ date: day(-44), to: BACK, supplier: ADDIS, reference: 'AMD-INV-12077', by: 'store' },
			[
				{ sku: 'PH-SGA15', qty: 15, cost: 16_000 },
				{ sku: 'PH-TSP30', qty: 25, cost: 10_900 },
				{ sku: 'PH-INH40', qty: 20, cost: 9_800 },
				{ sku: 'PH-SGA25', qty: 8, cost: 22_600 },
				{ sku: 'CHG-SAM25', qty: 20, cost: 1_350 }
			]
		);
		await money(tx, biz, {
			direction: 'out',
			settle: true,
			date: day(-42),
			method: 'Bank transfer — CBE',
			purpose: 'purchase',
			party: ADDIS,
			reference: 'FT26AMD12077',
			receipt: 'AMD-INV-12077',
			branch: 'BOL',
			by: 'clerk',
			verifiedBy: 'manager',
			documents: [grn]
		});
	});
	// Selam Tour buys earbuds and watches for its sales team; one pair comes back faulty.
	on(-36, async () => {
		saleSelam = await out(
			{
				type: 'issue',
				date: day(-36),
				from: BACK,
				customer: 'Selam Tour & Travel',
				party: 'Sales team',
				reference: 'STT/PR/0412',
				by: 'manager'
			},
			[
				{ sku: 'AUD-ORAFP', qty: 6 },
				{ sku: 'SW-ORAW2', qty: 6 },
				{ sku: 'PB-ORA10', qty: 6 }
			]
		);
	});
	on(-31, async () => {
		await returnGoods(
			tx,
			biz,
			{
				of: saleSelam,
				date: day(-31),
				by: 'manager',
				note: 'Left earbud does not charge; swapped under warranty with Merkato.'
			},
			{ 'AUD-ORAFP': 1 }
		);
		put(BACK, 'AUD-ORAFP', 1);
	});
	// A Redmi dropped on the Megenagna floor during a demo.
	on(-33, async () => {
		if (qtyAt(MEG, 'PH-RN13') < 1) return;
		await out(
			{
				type: 'adjustment',
				date: day(-33),
				from: MEG,
				reason: 'damage',
				note: 'Dropped during a customer demo; screen and frame cracked. Not covered.',
				by: 'megstore'
			},
			[{ sku: 'PH-RN13', qty: 1 }]
		);
	});
	// Twenty-five USB-C cables from the Shenzhen box were faulty: back for credit.
	on(-29, async () => {
		await returnGoods(
			tx,
			biz,
			{
				of: grnShenzhen,
				date: day(-29),
				by: 'manager',
				note: 'Cables do not fast-charge; supplier credits the next order.'
			},
			{ 'CBL-C2C': 25 }
		);
		take(BACK, 'CBL-C2C', 25);
	});
	// More iPhones by air.
	on(-26, async () => {
		const grn = await receive(
			{
				date: day(-26),
				to: BACK,
				supplier: GULF,
				reference: 'GMT-INV-2364 / AWB 176-4410 9310',
				currency: 'USD',
				rate: 157.2,
				landed: [
					{ kind: 'freight', amount: 9_000, description: 'Air freight Dubai–Addis' },
					{ kind: 'duty', amount: 121_000, description: 'Customs duty, excise and surtax' },
					{ kind: 'clearing', amount: 4_000, method: 'quantity', description: 'Clearing agent' }
				],
				by: 'owner'
			},
			[
				{ sku: 'PH-IP15', qty: 6, foreignCost: 705 },
				{ sku: 'PH-IP13', qty: 4, foreignCost: 445 },
				{ sku: 'AUD-APP2', qty: 4, foreignCost: 165 },
				{ sku: 'CHG-APL20', qty: 20, foreignCost: 11.5 }
			]
		);
		await money(tx, biz, {
			direction: 'out',
			settle: true,
			date: day(-27),
			method: 'Bank transfer — other bank',
			purpose: 'purchase',
			party: GULF,
			reference: 'TT/GMT/2364',
			description: 'Telegraphic transfer in USD; duty and clearing paid at customs',
			branch: 'BOL',
			by: 'owner',
			verifiedBy: 'manager',
			documents: [grn]
		});
	});
	// Abel's second collection.
	on(-22, async () => {
		await out(
			{
				type: 'issue',
				date: day(-22),
				from: BACK,
				customer: 'Abel Mobile Shop, Adama',
				party: 'Sent by Selam Bus',
				reference: 'Bus waybill SB-2390',
				by: 'manager'
			},
			[
				{ sku: 'PH-TSP30', qty: 4, price: 12_800 },
				{ sku: 'SP-UNI', qty: 40, price: 130 },
				{ sku: 'AUD-JBL110', qty: 10, price: 480 }
			]
		);
	});
	// Merkato restocks the small things.
	on(-18, async () => {
		const grn = await receive(
			{ date: day(-18), to: BACK, supplier: MERKATO, reference: 'MMA-3412', by: 'store' },
			[
				{ sku: 'PB-ORA10', qty: 20, cost: 1_250 },
				{ sku: 'AUD-JBL110', qty: 40, cost: 380 },
				{ sku: 'AUD-ORAFP', qty: 15, cost: 1_900 },
				{ sku: 'MEM-SD64', qty: 3, unit: 'Box', cost: 4_200 }
			]
		);
		await money(tx, biz, {
			direction: 'out',
			settle: true,
			date: day(-18),
			method: 'Cash',
			purpose: 'purchase',
			party: MERKATO,
			receipt: 'MMA-3412',
			branch: 'BOL',
			by: 'store',
			verifiedBy: 'manager',
			documents: [grn]
		});
	});

	// Habesha pays part of what it owes, keeping back 3% withholding on it.
	on(-24, async () => {
		await money(tx, biz, {
			direction: 'in',
			amount: 120_000,
			date: day(-24),
			method: 'Bank transfer — CBE',
			purpose: 'sale',
			party: 'Habesha Express Courier PLC',
			customer: 'Habesha Express Courier PLC',
			reference: 'FT26HEC0118A',
			description: 'Part payment for PO 2025/118',
			branch: 'BOL',
			by: 'clerk',
			verifiedBy: 'manager'
		});
	});
	on(-40, async () => {
		await money(tx, biz, {
			direction: 'in',
			amount: 30_000,
			date: day(-40),
			method: 'Telebirr',
			purpose: 'sale',
			party: 'Abel Mobile Shop, Adama',
			customer: 'Abel Mobile Shop, Adama',
			reference: 'CI9ABELADM1',
			branch: 'BOL',
			by: 'manager',
			verifiedBy: 'owner'
		});
	});

	// ── The days themselves ─────────────────────────────────────────────────────────────────
	const TILLS = [
		{ loc: BOLE, by: 'cashier', float: 3000, min: 4, max: 7, every: 1 },
		{ loc: MEG, by: 'megcashier', float: 2000, min: 2, max: 5, every: 1 }
	];
	for (let d = -68; d <= -1; d++) {
		await events.get(d)?.();

		// Monday restock: Megenagna's store from Bole, then both floors from their stores.
		if ((d + 68) % 7 === 6) {
			await restock(day(d), BACK, MEG_STORE, 'store', 2, {
				party: 'Company pickup',
				driver: 'Tamirat',
				plate: '3-A88213',
				receivedBy: 'megstore'
			});
			await restock(day(d), BACK, BOLE, 'store');
			await restock(day(d), MEG_STORE, MEG, 'megstore');
		}

		// Closed on a few Sundays and on the holiday.
		if ((d + 68) % 7 === 0 && rand() < 0.5) continue;

		for (const till of TILLS) {
			const count = till.min + Math.floor(rand() * (till.max - till.min + 1));
			const sales: TillSale[] = [];
			for (let i = 0; i < count; i++) {
				const s = aSale(till.loc, ref);
				if (s) sales.push(s);
			}
			// Dagim drops by for glass and covers at reseller prices, half on account.
			if (till.loc === BOLE && (d + 68) % 9 === 4 && qtyAt(BOLE, 'SP-UNI') >= 10) {
				sales.push({
					customer: 'Dagim Phone Repair',
					lines: [
						{ sku: 'SP-UNI', qty: 10, serials: take(BOLE, 'SP-UNI', 10) },
						...(qtyAt(BOLE, 'CASE-TSP30') >= 3
							? [{ sku: 'CASE-TSP30', qty: 3, serials: take(BOLE, 'CASE-TSP30', 3) }]
							: [])
					],
					pay: [{ method: 'Telebirr', amount: 1_000, reference: ref() }]
				});
			}
			if (!sales.length) continue;
			const off = d === -41 && till.loc === BOLE ? -50 : d === -17 && till.loc === MEG ? 20 : 0;
			await tillShift(
				tx,
				biz,
				{ by: till.by, location: till.loc, float: till.float, date: day(d), countedOff: off },
				sales
			);
		}
	}

	// ── Rent, salaries and bills ───────────────────────────────────────────────────────────
	for (const [d, month] of [
		[-70, 'Meskerem'],
		[-40, 'Tikimt'],
		[-10, 'Hidar']
	] as const) {
		await money(tx, biz, {
			direction: 'out',
			amount: 120_000,
			date: day(d),
			method: 'Bank transfer — CBE',
			purpose: 'expense',
			category: 'Rent',
			party: 'Morning Star Mall management',
			reference: `FT26MSM${month.slice(0, 3).toUpperCase()}`,
			description: `Bole shop rent, ${month}`,
			branch: 'BOL',
			by: 'clerk',
			verifiedBy: 'owner'
		});
		await money(tx, biz, {
			direction: 'out',
			amount: 85_000,
			date: day(d + 1),
			method: 'Bank transfer — CBE',
			purpose: 'expense',
			category: 'Rent',
			party: 'Zefmesh Grand Mall',
			reference: `FT26ZGM${month.slice(0, 3).toUpperCase()}`,
			description: `Megenagna shop rent, ${month}`,
			branch: 'MEG',
			by: 'clerk',
			verifiedBy: 'owner'
		});
		await money(tx, biz, {
			direction: 'out',
			amount: 96_500,
			date: day(d + 2),
			method: 'Bank transfer — CBE',
			purpose: 'expense',
			category: 'Salaries',
			party: 'Staff payroll (7 people)',
			reference: `PAY-${month.slice(0, 3).toUpperCase()}`,
			description: `Salaries, ${month}`,
			by: 'owner',
			verifiedBy: 'manager'
		});
		await money(tx, biz, {
			direction: 'out',
			amount: 4_800,
			date: day(d + 5),
			method: 'Telebirr',
			purpose: 'expense',
			category: 'Phone & internet',
			party: 'Ethio telecom — fibre internet, both shops',
			reference: `CI${month.slice(0, 3).toUpperCase()}ETF26`,
			by: 'clerk',
			verifiedBy: 'manager'
		});
	}

	// ── Paying for the opening stock ────────────────────────────────────────────────────────
	await money(tx, biz, {
		direction: 'out',
		settle: true,
		date: day(-72),
		method: 'Bank transfer — CBE',
		purpose: 'purchase',
		party: ADDIS,
		reference: 'FT26AMD11820',
		receipt: 'AMD-INV-11820',
		branch: 'BOL',
		by: 'clerk',
		verifiedBy: 'owner',
		documents: [grnAddis]
	});
	await money(tx, biz, {
		direction: 'out',
		settle: true,
		date: day(-73),
		method: 'Bank transfer — other bank',
		purpose: 'purchase',
		party: GULF,
		reference: 'TT/GMT/2291',
		description: 'Telegraphic transfer in USD; duty and clearing paid at customs',
		branch: 'BOL',
		by: 'owner',
		verifiedBy: 'manager',
		documents: [grnDubai]
	});
	await money(tx, biz, {
		direction: 'out',
		settle: true,
		date: day(-80),
		method: 'Bank transfer — other bank',
		purpose: 'purchase',
		party: SHENZHEN,
		reference: 'TT/GS/240918',
		description: 'Paid in advance against the proforma invoice',
		branch: 'BOL',
		by: 'owner',
		verifiedBy: 'manager',
		documents: [grnShenzhen]
	});
	await money(tx, biz, {
		direction: 'out',
		settle: true,
		date: day(-70),
		method: 'Cash',
		purpose: 'purchase',
		party: MERKATO,
		receipt: 'MMA-3307',
		branch: 'BOL',
		by: 'store',
		verifiedBy: 'manager',
		documents: [grnMerkato]
	});

	// ── Purchase orders ─────────────────────────────────────────────────────────────────────
	// Merkato brought the power banks but not the car chargers.
	const poMerkato = await purchaseOrderSeed(
		tx,
		biz,
		{ supplier: MERKATO, deliverTo: BACK, date: day(-6), expected: day(-4), by: 'manager' },
		[
			{ sku: 'PB-ORA10', qty: 20, price: 1_250 },
			{ sku: 'CHG-CAR', qty: 20, price: 520 }
		]
	);
	await receiveOrder(
		tx,
		biz,
		poMerkato,
		{ date: day(-4), by: 'store', reference: 'MMA-3480' },
		{ 'CHG-CAR': { qty: 0 } }
	);
	put(BACK, 'PB-ORA10', 20);
	// iPhones ordered from Dubai, on their way.
	await purchaseOrderSeed(
		tx,
		biz,
		{
			supplier: GULF,
			deliverTo: BACK,
			date: day(-3),
			expected: day(7),
			reference: 'GMT quotation Q-5532',
			by: 'owner'
		},
		[
			{ sku: 'PH-IP15', qty: 6, price: 118_000 },
			{ sku: 'AUD-APP2', qty: 4, price: 27_000 }
		]
	);
	// Next covers from Shenzhen, still being priced.
	await purchaseOrderSeed(
		tx,
		biz,
		{ supplier: SHENZHEN, deliverTo: BACK, date: day(0), by: 'clerk', draft: true },
		[
			{ sku: 'CASE-TSP30', qty: 100, price: 70 },
			{ sku: 'SP-UNI', qty: 10, unit: 'Pack', price: 450 },
			{ sku: 'CASE-A15-BOOK', qty: 40, price: 140 }
		]
	);

	// A transfer to Megenagna is on the road right now.
	await restock(day(0), BACK, MEG_STORE, 'store', 2, {
		party: 'Company pickup',
		driver: 'Tamirat',
		plate: '3-A88213',
		onTheRoad: true
	});

	// ── Proformas ───────────────────────────────────────────────────────────────────────────
	await proforma(
		tx,
		biz,
		{
			customer: 'Habesha Express Courier PLC',
			date: day(-3),
			location: BACK,
			by: 'manager',
			reference: 'Phones for 8 new riders',
			terms: 'Prices valid 15 days; dollar-priced items may change after that.',
			validDays: 15,
			status: 'sent'
		},
		[
			{ sku: 'PH-INH40', qty: 8 },
			{ sku: 'SP-UNI', qty: 8 },
			{ sku: 'PB-ORA10', qty: 8 }
		]
	);
	await proforma(
		tx,
		biz,
		{
			customer: 'Selam Tour & Travel',
			date: day(-2),
			location: BACK,
			by: 'manager',
			reference: 'Phones for the airport desk',
			status: 'accepted'
		},
		[
			{ sku: 'PH-SGA25', qty: 3 },
			{ sku: 'CASE-A25-ARM', qty: 3 }
		]
	);
	await proforma(
		tx,
		biz,
		{
			customer: 'Ethio Bright Academy',
			date: day(-1),
			location: BACK,
			by: 'clerk',
			reference: 'Phones for teachers',
			terms: 'Delivery within 3 working days of the order. Prices valid 15 days.'
		},
		[
			{ sku: 'PH-SGA15', qty: 12 },
			{ sku: 'CASE-A15-BOOK', qty: 12 }
		]
	);

	// ── Waiting to be posted ────────────────────────────────────────────────────────────────
	await receive(
		{
			date: day(0),
			to: BACK,
			supplier: ADDIS,
			reference: 'AMD-INV-12455',
			by: 'clerk',
			draft: true
		},
		[
			{ sku: 'PH-TSP30', qty: 20, cost: 10_900 },
			{ sku: 'PH-NK105', qty: 20, cost: 1_150 }
		]
	);

	// Shelf levels the reorder screen works from.
	await reorderRules(tx, biz, [
		['SP-UNI', BOLE, 12, 30],
		['CASE-TSP30', BOLE, 5, 12],
		['PH-TSP30', BOLE, 3, 8],
		['PH-SGA15', BOLE, 2, 6],
		['SP-UNI', MEG, 10, 25],
		['PH-INH40', MEG, 3, 6],
		['PH-IP15', BACK, 2, 8],
		['CBL-C2C', BACK, 20, 80]
	]);

	// Megenagna's count is under way.
	await stockTake(
		tx,
		biz,
		{
			location: MEG_STORE,
			date: day(0),
			by: 'megstore',
			note: 'Month-end count',
			open: true,
			countedShare: 0.4
		},
		[]
	);

	// Today: Mahlet's till is open at Bole.
	await tillShift(
		tx,
		biz,
		{ by: 'cashier', location: BOLE, float: 3000, date: day(0), open: true },
		[aSale(BOLE, ref), aSale(BOLE, ref), aSale(BOLE, ref)].filter((s): s is TillSale => !!s)
	);

	// Who sells: the two cashiers, and two brokers who bring buyers in with their codes. Phones pay
	// a fixed amount each, accessories a percent; a broker's own deal on phones beats everyone's.
	await salesTeam(tx, biz, {
		staff: [
			{ user: 'cashier', target: 400_000, code: 'MAHLET' },
			{ user: 'megcashier', target: 300_000 }
		],
		brokers: [
			{ name: 'Abel Tesfaye', phone: '+251 912 440 118', code: 'ABEL10', target: 250_000 },
			{ name: 'Kidist Alemu', phone: '+251 913 772 905', code: 'KIDIST', discount: 2 }
		],
		rules: [
			{ basis: 'sale', rate: 1 },
			{ category: 'Phones', basis: 'fixed', rate: 300 },
			{ person: 'Abel Tesfaye', category: 'Phones', basis: 'fixed', rate: 500 },
			{ category: 'Screen protectors', basis: 'sale', rate: 5 }
		],
		tiers: [
			{ threshold: 200_000, bonusAmount: 1_500 },
			{ threshold: 400_000, bonusAmount: 4_000 }
		],
		brokerEvery: 3
	});

	return biz;
}
