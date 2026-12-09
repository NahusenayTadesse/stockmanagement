import { and, eq, inArray, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import type { MySqlTable } from 'drizzle-orm/mysql-core';
import type { FeatureImpact } from '@nahu/admin-kit/features';
import { formatETB } from '@nahu/admin-kit/global';
import { db } from '$lib/server/db';
import {
	approvalRequest,
	barcode,
	branch,
	customer,
	fiscalDevice,
	item,
	organization,
	posCart,
	posShift,
	priceList,
	purchaseOrder,
	quote,
	requisition,
	stockCount,
	stockDocument,
	transactions
} from '$lib/server/db/schema';
import { creditSummary } from '$lib/server/credit';
import type { FeatureId } from '$lib/features';
import { m } from '$lib/paraglide/messages.js';

/**
 * What turning each feature off would leave behind, for the question Settings → Features asks
 * before it saves: open orders, stock on the road, items that still ask for a lot number. Facts
 * the owner should know, never a refusal — the decision is theirs.
 *
 * Also the follow-ups it offers (`options`), which `applyFeatureOptions` carries out.
 */

type Reader = Pick<typeof db, 'select'>;

async function count(reader: Reader, table: MySqlTable, where: (SQL | undefined)[]) {
	const [row] = await reader
		.select({ n: sql<number>`COUNT(*)` })
		.from(table)
		.where(and(...where));
	return Number(row?.n ?? 0);
}

/** The follow-ups, by the name the settings screen posts. */
export const FEATURE_OPTIONS = {
	stopLots: 'lots.stopTracking',
	stopSerials: 'serials.stopTracking'
} as const;

export async function featureImpact(
	orgId: number,
	reader: Reader = db
): Promise<Partial<Record<FeatureId, FeatureImpact>>> {
	const [
		customers,
		credit,
		lists,
		openQuotes,
		held,
		openShifts,
		codes,
		lotItems,
		serialItems,
		variants,
		openCounts,
		branches,
		inTransit,
		openRequisitions,
		openOrders,
		unverified,
		devices,
		pending,
		[org]
	] = await Promise.all([
		count(reader, customer, [
			eq(customer.orgId, orgId),
			eq(customer.isActive, true),
			isNull(customer.deletedAt)
		]),
		creditSummary(orgId, undefined, reader),
		count(reader, priceList, [
			eq(priceList.orgId, orgId),
			eq(priceList.isActive, true),
			isNull(priceList.deletedAt)
		]),
		count(reader, quote, [
			eq(quote.orgId, orgId),
			inArray(quote.status, ['draft', 'sent', 'accepted'])
		]),
		count(reader, posCart, [eq(posCart.orgId, orgId)]),
		count(reader, posShift, [eq(posShift.orgId, orgId), eq(posShift.status, 'open')]),
		count(reader, barcode, [eq(barcode.orgId, orgId), isNull(barcode.deletedAt)]),
		count(reader, item, [
			eq(item.orgId, orgId),
			isNull(item.deletedAt),
			or(eq(item.trackLots, true), eq(item.trackExpiry, true))
		]),
		count(reader, item, [
			eq(item.orgId, orgId),
			isNull(item.deletedAt),
			eq(item.trackSerials, true)
		]),
		count(reader, item, [
			eq(item.orgId, orgId),
			isNull(item.deletedAt),
			or(sql`${item.parentItemId} IS NOT NULL`, eq(item.isKit, true))
		]),
		count(reader, stockCount, [eq(stockCount.orgId, orgId), eq(stockCount.status, 'open')]),
		count(reader, branch, [
			eq(branch.orgId, orgId),
			eq(branch.status, true),
			isNull(branch.deletedAt)
		]),
		count(reader, stockDocument, [
			eq(stockDocument.orgId, orgId),
			eq(stockDocument.status, 'in_transit'),
			isNull(stockDocument.deletedAt)
		]),
		count(reader, requisition, [
			eq(requisition.orgId, orgId),
			inArray(requisition.status, ['submitted', 'approved'])
		]),
		count(reader, purchaseOrder, [
			eq(purchaseOrder.orgId, orgId),
			inArray(purchaseOrder.status, ['draft', 'ordered', 'partially_received'])
		]),
		count(reader, transactions, [
			eq(transactions.orgId, orgId),
			eq(transactions.status, 'recorded'),
			isNull(transactions.deletedAt)
		]),
		count(reader, fiscalDevice, [eq(fiscalDevice.orgId, orgId), ne(fiscalDevice.isActive, false)]),
		count(reader, approvalRequest, [
			eq(approvalRequest.orgId, orgId),
			eq(approvalRequest.status, 'pending')
		]),
		reader
			.select({ sms: organization.smsEnabled, einvoice: organization.einvoiceMode })
			.from(organization)
			.where(eq(organization.id, orgId))
	]);

	const owed = credit.reduce((sum, c) => sum + Math.max(0, c.balance), 0);
	/** The warnings that apply: a fact with nothing behind it is left out. */
	const facts = (...lines: (string | false)[]) => lines.filter((l): l is string => Boolean(l));

	return {
		sales: { warnings: [m.features_off_sales()] },
		customers: {
			warnings: facts(customers > 0 && m.features_off_customers({ count: customers }))
		},
		credit: {
			warnings: facts(owed > 0 && m.features_off_credit({ amount: formatETB(owed) }))
		},
		priceLists: { warnings: facts(lists > 0 && m.features_off_price_lists({ count: lists })) },
		quotes: { warnings: facts(openQuotes > 0 && m.features_off_quotes({ count: openQuotes })) },
		pos: { warnings: facts(held > 0 && m.features_off_pos_held({ count: held })) },
		shifts: { warnings: facts(openShifts > 0 && m.features_off_shifts({ count: openShifts })) },
		barcodes: { warnings: facts(codes > 0 && m.features_off_barcodes({ count: codes })) },
		lots: {
			warnings: facts(lotItems > 0 && m.features_off_lots({ count: lotItems })),
			options: lotItems
				? [
						{
							name: FEATURE_OPTIONS.stopLots,
							label: m.features_off_lots_option(),
							checked: true
						}
					]
				: []
		},
		serials: {
			warnings: facts(serialItems > 0 && m.features_off_serials({ count: serialItems })),
			options: serialItems
				? [
						{
							name: FEATURE_OPTIONS.stopSerials,
							label: m.features_off_serials_option()
						}
					]
				: []
		},
		variants: { warnings: facts(variants > 0 && m.features_off_variants({ count: variants })) },
		counts: { warnings: facts(openCounts > 0 && m.features_off_counts({ count: openCounts })) },
		branches: {
			warnings: facts(
				branches > 1 && m.features_off_branches({ count: branches }),
				inTransit > 0 && m.features_off_transit({ count: inTransit })
			)
		},
		requisitions: {
			warnings: facts(
				openRequisitions > 0 && m.features_off_requisitions({ count: openRequisitions })
			)
		},
		purchasing: {
			warnings: facts(openOrders > 0 && m.features_off_purchasing({ count: openOrders }))
		},
		money: {
			warnings: facts(
				m.features_off_money(),
				unverified > 0 && m.features_off_money_unverified({ count: unverified })
			)
		},
		fiscal: {
			warnings: facts((devices > 0 || Boolean(org?.einvoice)) && m.features_off_fiscal())
		},
		approvals: {
			warnings: facts(
				m.features_off_approvals(),
				pending > 0 && m.features_off_approvals_pending({ count: pending })
			)
		},
		sms: { warnings: facts(Boolean(org?.sms) && m.features_off_sms()) }
	};
}

/**
 * Carries out the follow-ups the owner ticked when turning features off — only for a feature that
 * is in fact being turned off.
 */
export async function applyFeatureOptions(
	tx: Pick<typeof db, 'update'>,
	orgId: number,
	removed: string[],
	options: Record<string, boolean>
) {
	if (removed.includes('lots') && options[FEATURE_OPTIONS.stopLots]) {
		// The lots already in stock stay, and are sold first-expiring-first as before.
		await tx
			.update(item)
			.set({ trackLots: false, trackExpiry: false })
			.where(and(eq(item.orgId, orgId), or(eq(item.trackLots, true), eq(item.trackExpiry, true))));
	}
	if (removed.includes('serials') && options[FEATURE_OPTIONS.stopSerials]) {
		await tx
			.update(item)
			.set({ trackSerials: false })
			.where(and(eq(item.orgId, orgId), eq(item.trackSerials, true)));
	}
}
