import { and, asc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { localToday } from '@nahu/admin-kit/time';
import { db } from '$lib/server/db';
import { qualified } from '$lib/server/db/sql';
import {
	barcode,
	category,
	item,
	itemUnit,
	serialUnit,
	stockBalance,
	uom
} from '$lib/server/db/schema';
import { availabilityAt } from '$lib/server/stock/availability';
import { kitsAvailable } from '$lib/server/items';

/**
 * Everything the till (or a sale recorded without it) sells from this location, with its units, codes and what is on the shelf.
 * Services and kits sell too: a service has no stock to run out of, a kit as many as its
 * components on this shelf make.
 */
export async function sellingCatalogue(orgId: number, locationId: number) {
	const onHand = sql<number>`COALESCE((
		SELECT SUM(${qualified(stockBalance, stockBalance.quantity)}) FROM ${stockBalance}
		WHERE ${qualified(stockBalance, stockBalance.itemId)} = ${qualified(item, item.id)}
			AND ${qualified(stockBalance, stockBalance.locationId)} = ${locationId}
	), 0)`;
	const items = await db
		.select({
			id: item.id,
			sku: item.sku,
			name: sql<string>`IF(${item.variantLabel} IS NULL, ${item.name}, CONCAT(${item.name}, ' — ', ${item.variantLabel}))`,
			nameAm: item.nameAm,
			image: item.image,
			stockTracked: item.stockTracked,
			isKit: item.isKit,
			category: category.name,
			baseUomId: item.baseUomId,
			unit: uom.symbol,
			taxCode: item.taxCode,
			totRate: item.totRate,
			trackSerials: item.trackSerials,
			/** Found goods need the date on them to be added at a sale. */
			trackExpiry: item.trackExpiry,
			onHand
		})
		.from(item)
		.innerJoin(uom, eq(uom.id, item.baseUomId))
		.leftJoin(category, eq(category.id, item.categoryId))
		.where(
			and(
				eq(item.orgId, orgId),
				eq(item.sellable, true),
				eq(item.isActive, true),
				isNull(item.deletedAt)
			)
		)
		.orderBy(asc(item.name));
	const ids = items.map((i) => i.id);
	const [units, codes] = ids.length
		? await Promise.all([
				db
					.select({
						itemId: itemUnit.itemId,
						uomId: itemUnit.uomId,
						factor: itemUnit.factor,
						unit: uom.symbol
					})
					.from(itemUnit)
					.innerJoin(uom, eq(uom.id, itemUnit.uomId))
					.where(and(inArray(itemUnit.itemId, ids), isNull(itemUnit.deletedAt))),
				db
					.select({ itemId: barcode.itemId, code: barcode.code, uomId: barcode.uomId })
					.from(barcode)
					.where(and(eq(barcode.orgId, orgId), isNull(barcode.deletedAt)))
			])
		: [[], []];
	const availability = await availabilityAt(orgId, locationId, localToday());
	const kits = await kitsAvailable(
		orgId,
		items.filter((i) => i.isKit).map((i) => i.id),
		locationId,
		new Map([...availability].map(([id, value]) => [id, value.sellable]))
	);
	return items.map((i) => ({
		...i,
		kind: i.isKit ? ('kit' as const) : i.stockTracked ? ('stock' as const) : ('service' as const),
		/** Null: nothing to run out of (a service, or a kit made only of services). */
		onHand: i.isKit
			? (kits.get(i.id) ?? 0) < 0
				? null
				: (kits.get(i.id) ?? 0)
			: i.stockTracked
				? (availability.get(i.id)?.sellable ?? 0)
				: null,
		physical: availability.get(i.id)?.onHand ?? 0,
		reserved: availability.get(i.id)?.reserved ?? 0,
		units: [
			{ uomId: i.baseUomId, unit: i.unit, factor: 1 },
			...units
				.filter((u) => u.itemId === i.id && u.uomId !== i.baseUomId)
				.map(({ uomId, unit, factor }) => ({ uomId, unit, factor }))
		],
		barcodes: codes.filter((c) => c.itemId === i.id).map(({ code, uomId }) => ({ code, uomId }))
	}));
}

export type SellingItem = Awaited<ReturnType<typeof sellingCatalogue>>[number];

/** The serial (IMEI) numbers in stock here, by item: to pick from, and to tell a new one. */
export async function serialsAt(orgId: number, locationId: number, itemIds: number[]) {
	const serials: Record<number, string[]> = {};
	if (!itemIds.length) return serials;
	const rows = await db
		.select({ itemId: serialUnit.itemId, number: serialUnit.serialNumber })
		.from(serialUnit)
		.where(
			and(
				eq(serialUnit.orgId, orgId),
				inArray(serialUnit.itemId, itemIds),
				eq(serialUnit.locationId, locationId),
				eq(serialUnit.status, 'in_stock')
			)
		)
		.orderBy(asc(serialUnit.serialNumber));
	for (const r of rows) (serials[r.itemId] ??= []).push(r.number);
	return serials;
}
