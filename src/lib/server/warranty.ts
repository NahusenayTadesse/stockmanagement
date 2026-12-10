/**
 * Warranty certificates: the business's templates (Settings → Warranty), and which lines of a sale
 * a certificate covers.
 */
import type { RequestEvent } from '@sveltejs/kit';
import { and, asc, desc, eq, gt, isNull, ne, sql } from 'drizzle-orm';
import { recordAudit } from '@nahu/admin-kit/server/audit';
import { sanitizeRichHtml } from '@nahu/admin-kit/server/richText';
import { db } from '$lib/server/db';
import { qualified } from '$lib/server/db/sql';
import { item, stockDocument, stockDocumentLine, warrantyTemplate } from '$lib/server/db/schema';
import { addMonths } from '$lib/billing';
import { builtInWarranty, type CoveredProduct, type WarrantyAccent } from '$lib/warranty';
import type { WarrantyForm } from '$lib/schemas/warranty';

const live = (orgId: number) =>
	and(eq(warrantyTemplate.orgId, orgId), isNull(warrantyTemplate.deletedAt));

/** The business's templates, the default first. */
export function listTemplates(orgId: number) {
	return db
		.select({
			id: warrantyTemplate.id,
			name: warrantyTemplate.name,
			title: warrantyTemplate.title,
			body: warrantyTemplate.body,
			accent: warrantyTemplate.accent,
			isDefault: warrantyTemplate.isDefault,
			updatedAt: warrantyTemplate.updatedAt
		})
		.from(warrantyTemplate)
		.where(live(orgId))
		.orderBy(desc(warrantyTemplate.isDefault), asc(warrantyTemplate.name));
}

export type PrintedWording = {
	id: number | null;
	name: string | null;
	title: string;
	body: string;
	accent: WarrantyAccent;
};

/** The wording to print: the one asked for, else the default, else the built-in one. */
export function chooseWording(
	templates: Awaited<ReturnType<typeof listTemplates>>,
	wanted: number | null,
	locale: string
): PrintedWording {
	const chosen =
		templates.find((t) => t.id === wanted) ?? templates.find((t) => t.isDefault) ?? templates[0];
	return chosen
		? {
				id: chosen.id,
				name: chosen.name,
				title: chosen.title,
				body: chosen.body,
				accent: chosen.accent
			}
		: { id: null, name: null, ...builtInWarranty(locale) };
}

/**
 * Saves a template (a new one when `id` is empty) and returns its id. The body is cleaned to the
 * rich-text allowlist on the way in, so every page that prints it prints safe HTML. The first
 * template is the default whatever was ticked, and ticking another moves the default to it.
 */
export async function saveTemplate(event: RequestEvent, orgId: number, data: WarrantyForm) {
	const userId = event.locals.user?.id ?? null;
	const values = {
		name: data.name,
		title: data.title,
		body: sanitizeRichHtml(data.body),
		accent: data.accent,
		isDefault: data.isDefault
	};
	return db.transaction(async (tx) => {
		const others = await tx
			.select({ id: warrantyTemplate.id, isDefault: warrantyTemplate.isDefault })
			.from(warrantyTemplate)
			.where(and(live(orgId), data.id ? ne(warrantyTemplate.id, data.id) : undefined));
		if (!others.some((o) => o.isDefault)) values.isDefault = true;
		if (values.isDefault && others.some((o) => o.isDefault)) {
			await tx
				.update(warrantyTemplate)
				.set({ isDefault: false, updatedBy: userId })
				.where(and(live(orgId), eq(warrantyTemplate.isDefault, true)));
		}

		if (data.id) {
			const [before] = await tx
				.select()
				.from(warrantyTemplate)
				.where(and(live(orgId), eq(warrantyTemplate.id, data.id)));
			if (!before) return null;
			await tx
				.update(warrantyTemplate)
				.set({ ...values, updatedBy: userId })
				.where(eq(warrantyTemplate.id, data.id));
			await recordAudit(tx, event, {
				table: 'warranty_template',
				recordId: data.id,
				action: 'update',
				before,
				after: values
			});
			return data.id;
		}
		const [{ id }] = await tx
			.insert(warrantyTemplate)
			.values({ ...values, orgId, createdBy: userId, updatedBy: userId })
			.$returningId();
		await recordAudit(tx, event, { table: 'warranty_template', recordId: id, action: 'create' });
		return id;
	});
}

/** Deletes a template; when it was the default, the oldest one left takes its place. */
export async function deleteTemplate(event: RequestEvent, orgId: number, id: number) {
	const userId = event.locals.user?.id ?? null;
	return db.transaction(async (tx) => {
		const [row] = await tx
			.select({ isDefault: warrantyTemplate.isDefault })
			.from(warrantyTemplate)
			.where(and(live(orgId), eq(warrantyTemplate.id, id)));
		if (!row) return false;
		await tx
			.update(warrantyTemplate)
			.set({ deletedAt: new Date(), deletedBy: userId, isDefault: false })
			.where(eq(warrantyTemplate.id, id));
		if (row.isDefault) {
			const [next] = await tx
				.select({ id: warrantyTemplate.id })
				.from(warrantyTemplate)
				.where(live(orgId))
				.orderBy(asc(warrantyTemplate.id))
				.limit(1);
			if (next) {
				await tx
					.update(warrantyTemplate)
					.set({ isDefault: true, updatedBy: userId })
					.where(eq(warrantyTemplate.id, next.id));
			}
		}
		await recordAudit(tx, event, { table: 'warranty_template', recordId: id, action: 'delete' });
		return true;
	});
}

/**
 * The SQL count of a sale's lines whose item carries a warranty: more than nought, and the sale
 * can print a certificate. For lists, as a correlated subquery on `stock_document`.
 */
export const warrantyLineCount = sql<number>`(
	SELECT COUNT(*) FROM ${stockDocumentLine}
	INNER JOIN ${item} ON ${qualified(item, item.id)} = ${qualified(stockDocumentLine, stockDocumentLine.itemId)}
	WHERE ${qualified(stockDocumentLine, stockDocumentLine.documentId)} = ${qualified(stockDocument, stockDocument.id)}
		AND ${qualified(stockDocumentLine, stockDocumentLine.deletedAt)} IS NULL
		AND ${qualified(item, item.warrantyMonths)} > 0
)`;

/** Whether a posted sale sold anything with a warranty, so a certificate can be printed for it. */
export async function saleHasWarranty(orgId: number, documentId: number) {
	const [row] = await db
		.select({ id: stockDocumentLine.id })
		.from(stockDocumentLine)
		.innerJoin(stockDocument, eq(stockDocument.id, stockDocumentLine.documentId))
		.innerJoin(item, eq(item.id, stockDocumentLine.itemId))
		.where(
			and(
				eq(stockDocument.id, documentId),
				eq(stockDocument.orgId, orgId),
				eq(stockDocument.type, 'issue'),
				eq(stockDocument.status, 'posted'),
				isNull(stockDocumentLine.deletedAt),
				gt(item.warrantyMonths, 0)
			)
		)
		.limit(1);
	return Boolean(row);
}

/**
 * The lines a certificate lists: those whose item has a warranty, each covered from the day of the
 * sale for the item's months.
 */
export function coveredProducts(
	lines: {
		id: number;
		item: string;
		sku: string | null;
		unit: string | null;
		quantity: number;
		serials: string | null;
		warrantyMonths: number | null;
	}[],
	soldOn: string
): CoveredProduct[] {
	return lines
		.filter((l) => (l.warrantyMonths ?? 0) > 0)
		.map((l) => ({
			id: l.id,
			name: l.item,
			sku: l.sku,
			unit: l.unit,
			quantity: Math.abs(l.quantity),
			serials: (l.serials ?? '')
				.split('\n')
				.map((s) => s.trim())
				.filter(Boolean),
			months: l.warrantyMonths!,
			from: soldOn,
			until: addMonths(soldOn, l.warrantyMonths!)
		}));
}
