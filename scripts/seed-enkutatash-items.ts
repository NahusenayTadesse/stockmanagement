/**
 * Puts Enkutatash's first items into its Quick store, from the photos in
 * `docs/enkutatash/seed images for enkutatash`.
 *
 * The number a photo is named by is what the item was bought for. The selling price is that plus
 * 1000 to 2500, more the dearer it was bought (rounded to 50), unless the name says what it sells
 * at. Everything is counted as 6 pieces, whatever the name says.
 *
 * Each item is made the way the Quick store makes one (an item, then an opening count
 * at its buying price, posted as a stock adjustment), so the stock is in the ledger, not just on the item. The photo is copied
 * into the files folder and set on the item.
 *
 *   npm run db:seed:enkutatash-items -- --yes        (local)
 *   node --env-file=.env bundle.mjs --yes            (bundled, on the server)
 *
 * The two handwritten lists (36 products of 6 each) follow, with the codes written on them and no
 * photos; and last, every item in the shop is brought to 6 on the shelf.
 *
 * Adds only items whose name is not there yet, so it is safe to run twice.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { db } from '$lib/server/db';
import {
	item,
	location,
	organization,
	stockDocument,
	stockBalance,
	stockDocumentLine,
	uom,
	user
} from '$lib/server/db/schema';
import { postDocument } from '$lib/server/stock/post';
import { localToday } from '@nahu/admin-kit/time';
import { ENKUTATASH, ENKUTATASH_OWNER } from './seed/enkutatash';
import { FILES_DIR } from './seed/helpers';

type Row = {
	/** The photo, in the folder. None: the item has no picture. */
	file?: string;
	/** The code written on the list: the item's own code. */
	code?: string;
	name: string;
	/** What it was bought for. */
	buy: number;
	/** Only where the name of the photo says it. */
	sell?: number;
	pcs?: number;
	/** A second item shot in the same photo. */
	also?: { name: string; buy: number };
};

const DEFAULT_PIECES = 6;

const ROWS: Row[] = [
	{ file: '600.jpg', name: 'Go-Des camera lens, iPhone 17 Pro Max (orange)', buy: 600 },
	{ file: '600 (1).jpg', name: 'Go-Des camera lens, iPhone 17 Pro Max (silver)', buy: 600 },
	{
		file: '750 c to c iphone cable 10pcs.jpg',
		name: 'USB-C to USB-C cable 60W (1 m)',
		buy: 750
	},
	{
		file: '800 Solfer Cable 10pcs.jpg',
		name: 'Soloffer Type-C cable CC-151 (1.5 m)',
		buy: 800
	},
	{ file: '1700.jpg', name: 'Soloffer car charger C259 (100W)', buy: 1700 },
	{ file: '1700 Car Charger.jpg', name: 'Soloffer car charger C252 (100W)', buy: 1700 },
	{ file: '1800 3pcs.jpg', name: 'Soloffer wall charger (Turbo PD)', buy: 1800 },
	{
		file: '1800 but sells at 2500 mounse 2pcs.jpg',
		name: 'Soloffer ergonomic wireless mouse MS-05',
		buy: 1800,
		sell: 2500
	},
	{ file: '2000 5pcs.jpg', name: 'Soloffer 4-in-1 cable CC-159 (240W)', buy: 2000 },
	{ file: '2500.jpg', name: 'Handheld folding fan S17', buy: 2500 },
	{ file: '2500 85watt charger.jpg', name: 'Soloffer GaN wall charger TC-105 (85W)', buy: 2500 },
	{ file: '2500 40 Iphone box.jpg', name: 'Apple-style 40W power adapter', buy: 2500 },
	{ file: '3800.jpg', name: 'Lenovo LE302 open-ear earbuds', buy: 3800 },
	{ file: '4000.jpg', name: 'Koosda wireless lavalier microphone KMP-153', buy: 4000 },
	{ file: '4200.jpg', name: 'Celebrat W85 ANC earbuds', buy: 4200 },
	{ file: '4800.jpg', name: 'Celebrat W90 AI translation earbuds', buy: 4800 },
	{ file: '5000.jpg', name: 'Bugani Fit B18 open-ear headphones', buy: 5000 },
	{ file: '5000 (1).jpg', name: 'JBL Soundgear Clips earbuds', buy: 5000 },
	{ file: '5000 Jbl Headset.jpg', name: 'JBL headset', buy: 5000 },
	{
		file: '5500Joyroom 10000 mah 2pcs and 7000 Joyroom 20000 mah 1pc.jpg',
		name: 'Joyroom power bank 10000 mAh (22.5W)',
		buy: 5500,
		also: { name: 'Joyroom power bank 20000 mAh (22.5W)', buy: 7000 }
	},
	{ file: '6800.jpg', name: 'Koosda AI capacitive microphone KMP-161AI', buy: 6800 },
	{ file: '6800 mic.jpg', name: 'Celebrat MP-02 lavalier microphone', buy: 6800 },
	{ file: '6800 Kossda Mic.jpg', name: 'Koosda AI wireless microphone', buy: 6800 },
	{ file: '7000.jpg', name: 'G9 wireless gaming headset', buy: 7000 },
	{ file: '7000 Studio Mic.jpg', name: 'Soloffer 4-in-1 microphone SOLO-K06', buy: 7000 },
	{ file: '9800 Camera.jpg', name: 'Smart camera (wireless, two-way audio)', buy: 9800 },

	// The handwritten lists: what each cost, and the code written beside it. No photos.
	{ name: 'Divider 143', code: 'DIV143', buy: 1450 },
	{ name: 'Divider 105', code: 'DIV105', buy: 1700 },
	{ name: 'Micro charger T04', code: 'T04', buy: 235 },
	{ name: 'Micro charger T03', code: 'T03', buy: 235 },
	{ name: 'Micro charger T01', code: 'T01', buy: 235 },
	{ name: 'Micro charger T18', code: 'T18', buy: 245 },
	{ name: 'Type-C charger T38', code: 'T38', buy: 245 },
	{ name: 'Micro charger T8', code: 'T8', buy: 290 },
	{ name: 'Micro charger T3', code: 'T3', buy: 280 },
	{ name: 'Type-C charger T48', code: 'T48', buy: 410 },
	{ name: 'Micro charger T58', code: 'T58', buy: 510 },
	{ name: 'Micro charger Tmo 11', code: 'TMO11', buy: 610 },
	{ name: 'Micro charger T888', code: 'T888', buy: 510 },
	{ name: 'Power bank 10000 mAh', code: 'PB10K', buy: 2000 },
	{ name: 'Power bank 20000 mAh', code: 'PB20K', buy: 2850 },
	{ name: 'Power bank 30000 mAh', code: 'PB30K', buy: 4200 },
	{ name: 'Power bank 40000 mAh', code: 'PB40K', buy: 4900 },
	{ name: 'Power bank 50000 mAh', code: 'PB50K', buy: 5900 },
	{ name: 'Power bank 60000 mAh', code: 'PB60K', buy: 7100 },
	{ name: 'Power bank 70000 mAh', code: 'PB70K', buy: 8000 },
	{ name: 'Power bank 80000 mAh', code: 'PB80K', buy: 9500 },
	{ name: 'Flash disk 16 GB Tmax', code: 'FL16T', buy: 860 },
	{ name: 'Flash disk 16 GB Lucky', code: 'FL16L', buy: 840 },
	{ name: 'Micro charger T08', code: 'T08', buy: 235 },
	{ name: 'Type-C charger T08', code: 'T08C', buy: 235 },
	{ name: '3-in-1 cable', code: 'C3IN1', buy: 290 },
	{ name: 'Plastic micro charger', code: 'PLM', buy: 85 },
	{ name: 'iPhone charger', code: 'IPH', buy: 135 },
	{ name: 'Charger Tmo B10', code: 'TMOB10', buy: 95 },
	{ name: 'Plastic Type-C charger', code: 'PLC', buy: 90 },
	{ name: 'Earphone Tmo O2', code: 'TMO02', buy: 2000 },
	{ name: 'T89 box', code: 'T89B', buy: 270 },
	{ name: 'Charger T89', code: 'T89', buy: 360 },
	{ name: 'iPhone charger T38', code: 'T38I', buy: 280 }
];

/**
 * 1000 to 2500 on top of what it cost: the dearer, the more, to the nearest 50. A thing that cost
 * under 1000 (a 235 charger) would sell for five times its cost that way, so those get 40% on top,
 * to the nearest 5.
 */
function sellingFor(buy: number) {
	if (buy < 1000) return Math.round((buy * 1.4) / 5) * 5;
	const lo = 600;
	const hi = 9800;
	const t = Math.min(1, Math.max(0, (buy - lo) / (hi - lo)));
	return buy + Math.round((1000 + t * 1500) / 50) * 50;
}

const DIR = process.env.ENKUTATASH_IMAGES ?? 'docs/enkutatash/seed images for enkutatash';

if (!process.argv.includes('--yes')) {
	console.error('This adds items to the live Enkutatash shop. Re-run with --yes to confirm.');
	process.exit(1);
}

const [owner] = await db
	.select({ id: user.id, orgId: user.orgId })
	.from(user)
	.innerJoin(organization, eq(organization.id, user.orgId))
	.where(and(eq(user.email, ENKUTATASH_OWNER), eq(organization.name, ENKUTATASH)));
if (!owner) throw new Error(`No ${ENKUTATASH} owner (${ENKUTATASH_OWNER}) in this database.`);

const [shop] = await db
	.select({ id: location.id })
	.from(location)
	.where(and(eq(location.orgId, owner.orgId), isNull(location.deletedAt)))
	.orderBy(location.id)
	.limit(1);
if (!shop) throw new Error(`${ENKUTATASH} has no place to keep stock.`);

const [piece] = await db
	.select({ id: uom.id })
	.from(uom)
	.where(and(eq(uom.orgId, owner.orgId), isNull(uom.deletedAt)))
	.orderBy(sql`${uom.symbol} = 'pcs' DESC`, uom.id)
	.limit(1);
if (!piece) throw new Error(`${ENKUTATASH} has no unit of count.`);

fs.mkdirSync(FILES_DIR, { recursive: true });
let added = 0;
let skipped = 0;

/** The Quick store's next item code (`$lib/server/items` has it, but loads the whole app). */
const CODE_PREFIX = 'ITM-';
async function nextCode(tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) {
	const [row] = await tx
		.select({
			top: sql<
				number | null
			>`MAX(CAST(SUBSTRING(${item.sku}, ${CODE_PREFIX.length + 1}) AS UNSIGNED))`
		})
		.from(item)
		.where(and(eq(item.orgId, owner.orgId), sql`${item.sku} REGEXP ${`^${CODE_PREFIX}[0-9]+$`}`));
	return `${CODE_PREFIX}${String(Number(row?.top ?? 0) + 1).padStart(4, '0')}`;
}

async function add(
	name: string,
	buy: number,
	pcs: number,
	sell: number,
	photo?: string,
	code?: string
) {
	const [have] = await db
		.select({ id: item.id })
		.from(item)
		.where(and(eq(item.orgId, owner.orgId), eq(item.name, name), isNull(item.deletedAt)));
	if (have) {
		skipped++;
		console.log(`• ${name}: already there`);
		return;
	}
	const made = await db.transaction(async (tx) => {
		const [row] = await tx
			.insert(item)
			.values({
				orgId: owner.orgId,
				sku: code || (await nextCode(tx)),
				name,
				baseUomId: piece.id,
				salePrice: sell,
				createdBy: owner.id
			})
			.$returningId();
		const [place] = await tx
			.select({ branchId: location.branchId })
			.from(location)
			.where(eq(location.id, shop.id));
		const today = localToday();
		const [doc] = await tx
			.insert(stockDocument)
			.values({
				orgId: owner.orgId,
				type: 'adjustment',
				branchId: place.branchId,
				docDate: today,
				fromLocationId: shop.id,
				reason: 'opening',
				note: 'Opening count',
				createdBy: owner.id
			})
			.$returningId();
		await tx.insert(stockDocumentLine).values({
			orgId: owner.orgId,
			documentId: doc.id,
			itemId: row.id,
			uomId: piece.id,
			quantity: pcs,
			unitCost: buy
		});
		await postDocument(tx, { orgId: owner.orgId, documentId: doc.id, userId: owner.id, today });
		return row;
	});
	if (photo) {
		const stored = `${randomUUID()}.jpg`;
		fs.copyFileSync(path.join(DIR, photo), path.join(FILES_DIR, stored));
		await db.update(item).set({ image: stored }).where(eq(item.id, made.id));
	}
	added++;
	console.log(`✓ ${name}: ${pcs} × buy ${buy}, sell ${sell}`);
}

/** Brings every item in the shop to this many on the shelf, by a counted adjustment. */
async function setAllTo(want: number) {
	const items = await db
		.select({ id: item.id, name: item.name, uomId: item.baseUomId })
		.from(item)
		.where(and(eq(item.orgId, owner.orgId), isNull(item.deletedAt)));
	const balances = await db
		.select({ itemId: stockBalance.itemId, q: stockBalance.quantity })
		.from(stockBalance)
		.where(and(eq(stockBalance.orgId, owner.orgId), eq(stockBalance.locationId, shop.id)));
	let changed = 0;
	for (const it of items) {
		const now = balances.filter((b) => b.itemId === it.id).reduce((n, b) => n + Number(b.q), 0);
		const delta = Math.round((want - now) * 10000) / 10000;
		if (delta === 0) continue;
		await db.transaction(async (tx) => {
			const [place] = await tx
				.select({ branchId: location.branchId })
				.from(location)
				.where(eq(location.id, shop.id));
			const today = localToday();
			const [doc] = await tx
				.insert(stockDocument)
				.values({
					orgId: owner.orgId,
					type: 'adjustment',
					branchId: place.branchId,
					docDate: today,
					fromLocationId: shop.id,
					reason: 'count',
					note: 'Counted: 6 of each',
					createdBy: owner.id
				})
				.$returningId();
			await tx.insert(stockDocumentLine).values({
				orgId: owner.orgId,
				documentId: doc.id,
				itemId: it.id,
				uomId: it.uomId,
				quantity: delta,
				unitCost: null
			});
			await postDocument(tx, {
				orgId: owner.orgId,
				documentId: doc.id,
				userId: owner.id,
				today,
				approved: true
			});
		});
		changed++;
		console.log(`  ${it.name}: ${now} → ${want}`);
	}
	console.log(`${changed} items counted to ${want}.`);
}

try {
	for (const r of ROWS) {
		await add(r.name, r.buy, DEFAULT_PIECES, r.sell ?? sellingFor(r.buy), r.file, r.code);
		if (r.also) {
			// Same photo, second product: its own copy, so deleting one never removes the other's.
			await add(r.also.name, r.also.buy, DEFAULT_PIECES, sellingFor(r.also.buy), r.file);
		}
	}
	console.log(`\n${added} items added, ${skipped} already there.`);
	await setAllTo(DEFAULT_PIECES);
} finally {
	process.exit(0);
}
