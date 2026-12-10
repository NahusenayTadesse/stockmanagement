import { m } from '$lib/paraglide/messages.js';
import { hasPermission, requirePermission } from '@nahu/admin-kit/server/permissions';
import { item } from '$lib/server/db/schema';
import { orgCrud, orgIdOf } from '$lib/server/tenant';
import { categoryOptions, itemCardOf, supplierOptions, unitOptions } from '$lib/server/options';
import { superValidate } from 'sveltekit-superforms';
import { zod4 } from 'sveltekit-superforms/adapters';
import { supplierSchema } from '$lib/schemas/suppliers';
import { checkItem, keepHiddenFields, newItemDefaults } from '$lib/server/items';
import { db } from '$lib/server/db';
import { stockBalance, uom } from '$lib/server/db/schema';
import { eq, sql } from 'drizzle-orm';
import { itemAdd, itemEdit } from '$lib/schemas/items';
import { setFlash } from 'sveltekit-flash-message/server';
import { generateBarcodes, itemsWithoutBarcode } from '$lib/server/barcodes';
import type { Actions, PageServerLoad } from './$types';

const crud = orgCrud({
	table: item,
	label: () => m.common_rec_item(),
	addSchema: itemAdd,
	editSchema: itemEdit,
	permission: 'items.manage',
	audit: 'item',
	fileFields: ['image'],
	transform: (values, event, before) =>
		checkItem(
			keepHiddenFields(values, event.locals.features, before),
			orgIdOf(event.locals),
			before
		)
});

export const load: PageServerLoad = async (event) => {
	const orgId = orgIdOf(event.locals);
	const [page, categoryList, unitList, totals, symbols, supplierList, defaults] = await Promise.all(
		[
			crud.load(event),
			categoryOptions(orgId),
			unitOptions(orgId),
			db
				.select({ itemId: stockBalance.itemId, onHand: sql<number>`SUM(${stockBalance.quantity})` })
				.from(stockBalance)
				.where(eq(stockBalance.orgId, orgId))
				.groupBy(stockBalance.itemId),
			db.select({ id: uom.id, symbol: uom.symbol }).from(uom).where(eq(uom.orgId, orgId)),
			supplierOptions(orgId),
			newItemDefaults(orgId, event.locals.features)
		]
	);
	// A new item starts in the usual unit, with the tracking the business chose already ticked.
	Object.assign(page.addForm.data, defaults);
	const suppliers = new Map(supplierList.map((s) => [s.value, s.name]));

	const categories = new Map(categoryList.map((c) => [c.value, c.name]));
	const units = new Map(unitList.map((u) => [u.value, u.name]));
	const onHand = new Map(totals.map((t) => [t.itemId, Number(t.onHand)]));
	const symbol = new Map(symbols.map((u) => [u.id, u.symbol]));
	// Variants hang under an item that is not itself a variant.
	const itemRows = page.rows as (typeof item.$inferSelect)[];
	const itemName = new Map(itemRows.map((r) => [r.id, r.name]));
	const parentList = itemRows
		.filter((r) => !r.parentItemId && !r.deletedAt)
		.map(itemCardOf)
		.sort((a, b) => a.name.localeCompare(b.name));

	return {
		...page,
		rows: (page.rows as (typeof item.$inferSelect)[]).map((row) => ({
			...row,
			status: row.isActive,
			categoryId: row.categoryId ?? 0,
			supplierId: row.supplierId ?? 0,
			supplier: row.supplierId ? (suppliers.get(row.supplierId) ?? '—') : '—',
			category: row.categoryId ? (categories.get(row.categoryId) ?? '—') : '—',
			unit: units.get(row.baseUomId) ?? '—',
			unitSymbol: symbol.get(row.baseUomId) ?? '',
			onHand: onHand.get(row.id) ?? 0,
			parentItemId: row.parentItemId ?? 0,
			parent: row.parentItemId ? (itemName.get(row.parentItemId) ?? '—') : '',
			variantLabel: row.variantLabel ?? '',
			// Empty text columns are NULL; the edit form's schema wants strings.
			nameAm: row.nameAm ?? '',
			description: row.description ?? ''
		})),
		parentList: [{ value: 0, name: '— Not a variant —' }, ...parentList],
		categoryList: [{ value: 0, name: '— None —' }, ...categoryList],
		unitList,
		supplierList: [{ value: 0, name: m.stock_no_main_supplier() }, ...supplierList],
		supplierForm: hasPermission(event.locals, 'suppliers.manage')
			? await superValidate(zod4(supplierSchema))
			: undefined,
		canManage: hasPermission(event.locals, 'items.manage'),
		withoutBarcode: await itemsWithoutBarcode(orgId)
	};
};

export const actions: Actions = {
	...crud.actions,

	/** In-store EAN-13 codes for every item that has no barcode yet, ready for labels. */
	generateBarcodes: async ({ locals, cookies }) => {
		requirePermission(locals, 'items.manage');
		const { given, clashes } = await db.transaction((tx) => generateBarcodes(tx, orgIdOf(locals)));
		setFlash(
			{
				type: given || !clashes ? 'success' : 'error',
				message:
					(given ? m.stock_barcodes_given({ count: given }) : m.stock_barcodes_all_have()) +
					(clashes ? m.stock_barcodes_clashes({ count: clashes }) : '')
			},
			cookies
		);
		return { given, clashes };
	}
};
