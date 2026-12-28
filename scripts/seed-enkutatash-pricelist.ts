/**
 * Enkutatash's selling price list (`docs/enkutatash/seed images for enkutatash/Phone accessories
 * selling price list.pdf`, 28 Dec 2026): 55 lines. A line that is an item the shop already has
 * takes the list's name and price (photo, stock and cost stay); a line that is not is added, 6 on
 * the shelf, no buying price (the list has none) and no photo.
 *
 *   npm run db:seed:enkutatash-pricelist -- --yes      (local)
 *   node --env-file=.env bundle.mjs --yes              (bundled, on the server)
 *
 * Safe to run twice: it looks an item up by the list's name as well as by its old one.
 */
import { and, eq, isNull, sql } from 'drizzle-orm';
import { localToday } from '@nahu/admin-kit/time';
import { db } from '$lib/server/db';
import {
	item,
	location,
	organization,
	stockDocument,
	stockDocumentLine,
	uom,
	user
} from '$lib/server/db/schema';
import { postDocument } from '$lib/server/stock/post';
import { ENKUTATASH, ENKUTATASH_OWNER } from './seed/enkutatash';

type Line = {
	/** What the list calls it, and what it sells for. */
	name: string;
	price: number;
	/** The item the shop has under another name. Empty: a new one. */
	was?: string;
	/** For a new item, or to correct an existing item's code. */
	code?: string;
};

const LINES: Line[] = [
	{ name: 'Power bank 10,000 mAh', price: 3900, was: 'Power bank 10000 mAh' },
	{ name: 'Power bank 20,000 mAh', price: 6500, was: 'Power bank 20000 mAh' },
	{ name: 'Power bank 30,000 mAh', price: 8600, was: 'Power bank 30000 mAh' },
	{ name: 'Power bank 40,000 mAh', price: 9900, was: 'Power bank 40000 mAh' },
	{ name: 'Power bank 50,000 mAh', price: 12500, was: 'Power bank 50000 mAh' },
	{ name: 'Power bank 60,000 mAh', price: 13800, was: 'Power bank 60000 mAh' },
	{ name: 'Power bank 70,000 mAh', price: 16500, was: 'Power bank 70000 mAh' },
	{ name: 'Power bank 80,000 mAh', price: 16500, was: 'Power bank 80000 mAh' },
	{
		name: 'Joyroom power bank 20,000 mAh',
		price: 9500,
		was: 'Joyroom power bank 20000 mAh (22.5W)'
	},
	{ name: 'Charger T01 Micro', price: 450, was: 'Micro charger T01' },
	{ name: 'Charger T03 Micro', price: 700, was: 'Micro charger T03' },
	{ name: 'Charger T04 Micro', price: 750, was: 'Micro charger T04' },
	{ name: 'Charger T08 Micro', price: 700, was: 'Micro charger T08' },
	{ name: 'Charger T08 Type-C', price: 700, was: 'Type-C charger T08' },
	{ name: 'Charger T18 Micro', price: 650, was: 'Micro charger T18' },
	{ name: 'Charger T38 Type-C', price: 600, was: 'Type-C charger T38' },
	{ name: 'Charger T3 Micro', price: 950, was: 'Micro charger T3' },
	{ name: 'Charger T38 iPhone', price: 600, was: 'iPhone charger T38' },
	{ name: 'Charger T3 Type-C', price: 950, code: 'T3C' },
	{ name: 'Charger T89', price: 800, was: 'Charger T89' },
	{ name: 'Charger T48 Type-C', price: 980, was: 'Type-C charger T48' },
	{ name: 'Charger T58 Type-C', price: 890, was: 'Micro charger T58' },
	{ name: 'Charger T888 Type-C', price: 950, was: 'Micro charger T888' },
	{ name: 'Charger TMC 11 Type-C', price: 1250, was: 'Micro charger Tmo 11' },
	{ name: 'Apple USB-C 60W charger', price: 1500, was: 'USB-C to USB-C cable 60W (1 m)' },
	{ name: 'Soloffer TC82 PD charger', price: 2800, was: 'Soloffer wall charger (Turbo PD)' },
	{ name: 'Soloffer 100W car charger C259', price: 2900, was: 'Soloffer car charger C259 (100W)' },
	{ name: 'Soloffer 100W car charger C252', price: 2900, was: 'Soloffer car charger C252 (100W)' },
	{ name: 'Soloffer TC80 charger', price: 3200, code: 'TC80' },
	{ name: 'Soloffer 67W charger', price: 4000, code: 'SOL67' },
	{ name: 'Apple 40W dynamic adapter', price: 5000, was: 'Apple-style 40W power adapter' },
	{
		name: 'Soloffer TC105 GaN charger 85W',
		price: 6500,
		was: 'Soloffer GaN wall charger TC-105 (85W)'
	},
	{ name: 'Cable plastic Micro', price: 500, was: 'Plastic micro charger' },
	{ name: 'Cable plastic Type-C', price: 500, was: 'Plastic Type-C charger' },
	{ name: 'Cable TMC B10', price: 500, was: 'Charger Tmo B10' },
	{ name: 'Cable iPhone', price: 500, was: 'iPhone charger' },
	{ name: 'Cable 3-in-1', price: 435, was: '3-in-1 cable' },
	{ name: 'Soloffer 100W cable', price: 2000, was: 'Soloffer Type-C cable CC-151 (1.5 m)' },
	{ name: '240W cable', price: 3800, was: 'Soloffer 4-in-1 cable CC-159 (240W)' },
	{ name: 'Flash drive 16 GB Lucky', price: 1450, was: 'Flash disk 16 GB Lucky' },
	{ name: 'Flash drive 16 GB Tmax', price: 1550, was: 'Flash disk 16 GB Tmax' },
	{ name: 'Earphone TMC 02', price: 3000, was: 'Earphone Tmo O2' },
	{ name: 'Celebrat AI translator', price: 6800, was: 'Celebrat W90 AI translation earbuds' },
	{ name: 'Celebrat AI headphone', price: 7500, was: 'Celebrat W85 ANC earbuds' },
	{
		name: 'Koosda lavalier microphone',
		price: 8000,
		was: 'Koosda wireless lavalier microphone KMP-153'
	},
	{ name: 'Bugani over-ear headphone', price: 8000, was: 'Bugani Fit B18 open-ear headphones' },
	{ name: 'JBL SoundGear Clip', price: 8500, was: 'JBL Soundgear Clips earbuds' },
	{ name: 'Koosda microphone', price: 9500, was: 'Koosda AI capacitive microphone KMP-161AI' },
	{
		name: 'Soloffer 4-in-1 studio microphone',
		price: 9800,
		was: 'Soloffer 4-in-1 microphone SOLO-K06'
	},
	{ name: 'Divider 103', price: 2500, was: 'Divider 143', code: 'DIV103' },
	{ name: 'Divider 105', price: 3000, was: 'Divider 105' },
	{ name: 'Box T89', price: 405, was: 'T89 box' },
	{ name: 'Soloffer mouse', price: 3000, was: 'Soloffer ergonomic wireless mouse MS-05' },
	{ name: 'S17 high-speed fan', price: 3800, was: 'Handheld folding fan S17' },
	{ name: 'Ring light', price: 9500, code: 'RING' },
	{ name: 'Smart security camera', price: 13500, was: 'Smart camera (wireless, two-way audio)' }
];

const NEW_PIECES = 6;
const CODE_PREFIX = 'ITM-';

if (!process.argv.includes('--yes')) {
	console.error('This changes the live Enkutatash shop. Re-run with --yes to confirm.');
	process.exit(1);
}

const [owner] = await db
	.select({ id: user.id, orgId: user.orgId })
	.from(user)
	.innerJoin(organization, eq(organization.id, user.orgId))
	.where(and(eq(user.email, ENKUTATASH_OWNER), eq(organization.name, ENKUTATASH)));
if (!owner) throw new Error(`No ${ENKUTATASH} owner (${ENKUTATASH_OWNER}) in this database.`);
const [shop] = await db
	.select({ id: location.id, branchId: location.branchId })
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

const byName = async (name: string) =>
	(
		await db
			.select({ id: item.id, sku: item.sku })
			.from(item)
			.where(and(eq(item.orgId, owner.orgId), eq(item.name, name), isNull(item.deletedAt)))
	)[0];

let updated = 0;
let added = 0;
const missing: string[] = [];

for (const l of LINES) {
	const have = (await byName(l.name)) ?? (l.was ? await byName(l.was) : undefined);
	if (have) {
		const code = l.code && l.code !== have.sku ? { sku: l.code } : {};
		if (code.sku) {
			const [clash] = await db
				.select({ id: item.id })
				.from(item)
				.where(and(eq(item.orgId, owner.orgId), eq(item.sku, code.sku)));
			if (clash && clash.id !== have.id) delete (code as { sku?: string }).sku;
		}
		await db
			.update(item)
			.set({ name: l.name, salePrice: l.price, updatedBy: owner.id, ...code })
			.where(eq(item.id, have.id));
		updated++;
		console.log(`↻ ${l.was && l.was !== l.name ? `${l.was} → ` : ''}${l.name}: sell ${l.price}`);
		continue;
	}
	if (l.was) missing.push(`${l.name} (looked for "${l.was}")`);
	await db.transaction(async (tx) => {
		const [top] = await tx
			.select({
				top: sql<
					number | null
				>`MAX(CAST(SUBSTRING(${item.sku}, ${CODE_PREFIX.length + 1}) AS UNSIGNED))`
			})
			.from(item)
			.where(and(eq(item.orgId, owner.orgId), sql`${item.sku} REGEXP ${`^${CODE_PREFIX}[0-9]+$`}`));
		const sku = l.code ?? `${CODE_PREFIX}${String(Number(top?.top ?? 0) + 1).padStart(4, '0')}`;
		const [row] = await tx
			.insert(item)
			.values({
				orgId: owner.orgId,
				sku,
				name: l.name,
				baseUomId: piece.id,
				salePrice: l.price,
				createdBy: owner.id
			})
			.$returningId();
		const today = localToday();
		const [doc] = await tx
			.insert(stockDocument)
			.values({
				orgId: owner.orgId,
				type: 'adjustment',
				branchId: shop.branchId,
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
			quantity: NEW_PIECES,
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
	added++;
	console.log(`✓ ${l.name}: new, ${NEW_PIECES} × sell ${l.price}, no buying price`);
}
console.log(`\n${updated} updated, ${added} added.`);
if (missing.length)
	console.log(`Not found under the old name, added as new:\n  ${missing.join('\n  ')}`);
process.exit(0);
