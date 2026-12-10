/**
 * Picker options (`{ value, name }[]`), always of the viewer's own business, active and not
 * deleted. The load of any form that offers a choice calls these; the matching action checks the
 * chosen id belongs to the business too (`belongsToOrg`), because a form can post any id.
 */
import { and, asc, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import type { AnyMySqlColumn, MySqlTable } from 'drizzle-orm/mysql-core';
import { db } from '$lib/server/db';
import {
	branch,
	category,
	customer,
	item,
	location,
	lot,
	paymentMethod,
	priceList,
	roles,
	supplier,
	uom
} from '$lib/server/db/schema';
import { m } from '$lib/paraglide/messages.js';

export const branchOptions = (orgId: number) =>
	db
		.select({ value: branch.id, name: branch.name })
		.from(branch)
		.where(and(eq(branch.orgId, orgId), eq(branch.status, true), isNull(branch.deletedAt)))
		.orderBy(asc(branch.name));

/**
 * Locations to choose from: never the system's transit locations, and — given the viewer's branch
 * scope — only their branches' (`$lib/server/scope`).
 */
export const locationOptions = (orgId: number, scope: number[] | null = null) =>
	db
		.select({
			value: location.id,
			name: sql<string>`CONCAT(${branch.name}, ' · ', ${location.name})`,
			branchId: location.branchId,
			kind: location.kind
		})
		.from(location)
		.innerJoin(branch, eq(branch.id, location.branchId))
		.where(
			and(
				eq(location.orgId, orgId),
				eq(location.status, true),
				isNull(location.deletedAt),
				ne(location.kind, 'transit'),
				scope ? (scope.length ? inArray(location.branchId, scope) : eq(location.id, -1)) : undefined
			)
		)
		.orderBy(asc(branch.name), asc(location.name));

export const categoryOptions = (orgId: number) =>
	db
		.select({ value: category.id, name: category.name })
		.from(category)
		.where(and(eq(category.orgId, orgId), eq(category.status, true), isNull(category.deletedAt)))
		.orderBy(asc(category.name));

/** Active price lists. */
export const priceListOptions = (orgId: number) =>
	db
		.select({ value: priceList.id, name: priceList.name })
		.from(priceList)
		.where(
			and(eq(priceList.orgId, orgId), eq(priceList.isActive, true), isNull(priceList.deletedAt))
		)
		.orderBy(asc(priceList.name));

export const unitOptions = (orgId: number) =>
	db
		.select({ value: uom.id, name: sql<string>`CONCAT(${uom.name}, ' (', ${uom.symbol}, ')')` })
		.from(uom)
		.where(and(eq(uom.orgId, orgId), eq(uom.status, true), isNull(uom.deletedAt)))
		.orderBy(asc(uom.name));

/**
 * An item as a picker card: its name (with the variant), its code under it, and its photo. The
 * item fields use the kit's image picker, whose search covers the code as well.
 */
const itemCard = {
	value: item.id,
	name: sql<string>`IF(${item.variantLabel} IS NULL, ${item.name}, CONCAT(${item.name}, ' (', ${item.variantLabel}, ')'))`,
	description: item.sku,
	image: item.image
};

/** Everything that can go on a sale: stocked items, services and kits (which have no stock of their own). */
export const saleItemOptions = (orgId: number) =>
	db
		.select(itemCard)
		.from(item)
		.where(
			and(
				eq(item.orgId, orgId),
				eq(item.isActive, true),
				eq(item.sellable, true),
				isNull(item.deletedAt)
			)
		)
		.orderBy(asc(item.name));

export const itemOptions = (orgId: number) =>
	db
		.select(itemCard)
		.from(item)
		.where(
			and(
				eq(item.orgId, orgId),
				eq(item.isActive, true),
				eq(item.stockTracked, true),
				isNull(item.deletedAt)
			)
		)
		.orderBy(asc(item.name));

/** The same, for a picker built from rows already loaded: kit components, a variant's parent. */
export const itemCardOf = (row: {
	id: number;
	name: string;
	variantLabel?: string | null;
	sku: string;
	image: string | null;
}) => ({
	value: row.id,
	name: row.variantLabel ? `${row.name} (${row.variantLabel})` : row.name,
	description: row.sku,
	image: row.image
});

/** Lots that still exist in some quantity, labelled with their item and expiry. */
export const lotOptions = (orgId: number) =>
	db
		.select({
			value: lot.id,
			name: sql<string>`CONCAT(${item.name}, ${` · ${m.admin_opt_lot()} `}, ${lot.lotNumber}, COALESCE(CONCAT(${` · ${m.admin_opt_exp()} `}, ${lot.expiryDate}), ''))`
		})
		.from(lot)
		.innerJoin(item, eq(item.id, lot.itemId))
		.where(eq(lot.orgId, orgId))
		.orderBy(asc(item.name), asc(lot.expiryDate));

export const methodOptions = (orgId: number) =>
	db
		.select({ value: paymentMethod.id, name: paymentMethod.name })
		.from(paymentMethod)
		.where(
			and(
				eq(paymentMethod.orgId, orgId),
				eq(paymentMethod.status, true),
				isNull(paymentMethod.deletedAt)
			)
		)
		.orderBy(asc(paymentMethod.name));

/** Active customers, labelled with their phone when they left one — names repeat. */
export const customerOptions = (orgId: number) =>
	db
		.select({
			value: customer.id,
			name: sql<string>`CONCAT(${customer.name}, IF(${customer.phone} IS NULL, '', CONCAT(' · ', ${customer.phone})))`
		})
		.from(customer)
		.where(and(eq(customer.orgId, orgId), eq(customer.isActive, true), isNull(customer.deletedAt)))
		.orderBy(asc(customer.name));

/** Active suppliers, labelled with their phone so two of the same name can be told apart. */
export const supplierOptions = (orgId: number) =>
	db
		.select({
			value: supplier.id,
			name: sql<string>`CONCAT(${supplier.name}, IF(${supplier.phone} = '', '', CONCAT(' · ', ${supplier.phone})))`
		})
		.from(supplier)
		.where(and(eq(supplier.orgId, orgId), eq(supplier.isActive, true), isNull(supplier.deletedAt)))
		.orderBy(asc(supplier.name));

export const roleOptions = (orgId: number) =>
	db
		.select({ value: roles.id, name: roles.name })
		.from(roles)
		.where(and(eq(roles.orgId, orgId), eq(roles.isActive, true), isNull(roles.deletedAt)))
		.orderBy(asc(roles.name));

/** "Choose a branch from the list.", in the viewer's language. */
function chooseFromList(label: string): string {
	const known: Record<string, () => string> = {
		branch: m.admin_opt_choose_branch,
		category: m.admin_opt_choose_category,
		supplier: m.admin_opt_choose_supplier,
		unit: m.admin_opt_choose_unit,
		customer: m.admin_opt_choose_customer,
		item: m.admin_opt_choose_item,
		location: m.admin_opt_choose_location
	};
	return known[label]?.() ?? m.admin_opt_choose_from_list({ label });
}

/**
 * Refuses the write unless `id` is a row of this business. For foreign keys posted by a form:
 * without it, a crafted request could file a location under another business's branch.
 */
export async function belongsToOrg(
	table: MySqlTable & { id: AnyMySqlColumn; orgId: AnyMySqlColumn },
	id: unknown,
	orgId: number,
	field: string,
	label: string
) {
	if (id === null || id === undefined || id === '' || id === 0) return;
	const [row] = await db
		.select({ id: table.id })
		.from(table)
		.where(and(eq(table.id, Number(id)), eq(table.orgId, orgId)))
		.limit(1);
	if (!row) throw new WriteRefused(field, chooseFromList(label));
}
