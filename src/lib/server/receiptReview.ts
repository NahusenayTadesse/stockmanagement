/**
 * Check receipts: the payments waiting for a second person, each with its screenshot beside what
 * to compare it against, and the two answers — verified (the money is really there) or rejected
 * (it never arrived, so the payment is voided and stops counting).
 *
 * The checks are the reviewer's eyes, not a verdict. The same image sent for another payment, a
 * date after the day it was typed in, a transfer with no screenshot: each is flagged so the
 * reviewer looks twice, and the reviewer still decides.
 *
 * Maker-checker: whoever recorded a payment does not verify it, unless they hold everything.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { alias } from 'drizzle-orm/mysql-core';
import { and, desc, eq, inArray, isNotNull, isNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { recordAudit, type AuditRequest } from '@nahu/admin-kit/server/audit';
import { resolveStoredFile } from '@nahu/admin-kit/server/files';
import { db } from '$lib/server/db';
import {
	branch,
	paymentMethod,
	stockDocument,
	transactionAttachment,
	transactions,
	user
} from '$lib/server/db/schema';
import { scopeWhere, type Scope } from '$lib/server/scope';
import { qualified } from '$lib/server/db/sql';
import type { Tx } from '$lib/server/stock/post';
import { nameOf, notify } from '$lib/server/notify';
import { afterVoid, voidBlocker } from '$lib/server/voids';
import { closedReason } from '$lib/server/books';
import { m } from '$lib/paraglide/messages.js';

export const REVIEW_TABS = ['waiting', 'verified', 'rejected', 'all'] as const;
export type ReviewTab = (typeof REVIEW_TABS)[number];

/** The most rows a tab lists; the waiting tab is rarely near it. */
const LIMIT = 500;

type Reader = typeof db | Tx;

const recorder = alias(user, 'review_recorder');
const verifier = alias(user, 'review_verifier');
const rejecter = alias(user, 'review_rejecter');

function tabWhere(tab: ReviewTab): SQL | undefined {
	switch (tab) {
		case 'waiting':
			return eq(transactions.status, 'recorded');
		case 'verified':
			return eq(transactions.status, 'verified');
		case 'rejected':
			return isNotNull(transactions.rejectedAt);
		default:
			return undefined;
	}
}

/** The sale or other document a payment is for: linked from the document, or one of its payments. */
const documentOf = sql<string | null>`COALESCE(
	(SELECT ${stockDocument.id} FROM ${stockDocument}
		WHERE ${stockDocument.transactionId} = ${qualified(transactions, transactions.id)} LIMIT 1),
	${transactions.documentId}
)`;

/** How many are waiting, in the viewer's branches: the count on the tab and the app's task. */
export async function waitingCount(orgId: number, scope: Scope) {
	const [row] = await db
		.select({ n: sql<number>`COUNT(*)` })
		.from(transactions)
		.where(
			and(
				eq(transactions.orgId, orgId),
				isNull(transactions.deletedAt),
				eq(transactions.status, 'recorded'),
				scopeWhere(scope, transactions.branchId)
			)
		);
	return Number(row?.n ?? 0);
}

/** One tab's payments, oldest waiting first (the queue), newest first otherwise. */
export async function reviewRows(
	orgId: number,
	scope: Scope,
	tab: ReviewTab,
	viewer: { id: string | undefined; isSuperAdmin: boolean },
	/** The database, or the caller's transaction (tests read their own uncommitted rows). */
	reader: Reader = db
) {
	const rows = await reader
		.select({
			id: transactions.id,
			occurredOn: transactions.occurredOn,
			createdAt: transactions.createdAt,
			direction: transactions.direction,
			amount: transactions.amount,
			withheld: transactions.withheld,
			purpose: transactions.purpose,
			method: paymentMethod.name,
			methodKind: paymentMethod.kind,
			methodAccount: paymentMethod.accountNumber,
			reference: transactions.reference,
			receiptNumber: transactions.receiptNumber,
			party: transactions.party,
			description: transactions.description,
			status: transactions.status,
			branch: branch.name,
			createdBy: transactions.createdBy,
			recordedBy: recorder.name,
			verifiedBy: verifier.name,
			verifiedAt: transactions.verifiedAt,
			rejectedBy: rejecter.name,
			rejectedAt: transactions.rejectedAt,
			voidReason: transactions.voidReason,
			documentId: documentOf
		})
		.from(transactions)
		.leftJoin(paymentMethod, eq(paymentMethod.id, transactions.paymentMethodId))
		.leftJoin(branch, eq(branch.id, transactions.branchId))
		.leftJoin(recorder, eq(recorder.id, transactions.createdBy))
		.leftJoin(verifier, eq(verifier.id, transactions.verifiedBy))
		.leftJoin(rejecter, eq(rejecter.id, transactions.rejectedBy))
		.where(
			and(
				eq(transactions.orgId, orgId),
				isNull(transactions.deletedAt),
				tabWhere(tab),
				scopeWhere(scope, transactions.branchId)
			)
		)
		.orderBy(
			...(tab === 'waiting'
				? [transactions.occurredOn, transactions.id]
				: [desc(transactions.occurredOn), desc(transactions.id)])
		)
		.limit(LIMIT);
	if (!rows.length) return [];

	const ids = rows.map((r) => r.id);
	const docIds = [...new Set(rows.map((r) => Number(r.documentId)).filter(Boolean))];
	const [files, docs] = await Promise.all([
		reader
			.select({
				id: transactionAttachment.id,
				transactionId: transactionAttachment.transactionId,
				fileName: transactionAttachment.fileName,
				mimeType: transactionAttachment.mimeType,
				fileHash: transactionAttachment.fileHash
			})
			.from(transactionAttachment)
			.where(
				and(
					eq(transactionAttachment.orgId, orgId),
					inArray(transactionAttachment.transactionId, ids),
					isNull(transactionAttachment.deletedAt)
				)
			)
			.orderBy(transactionAttachment.id),
		docIds.length
			? reader
					.select({ id: stockDocument.id, number: stockDocument.number, type: stockDocument.type })
					.from(stockDocument)
					.where(and(eq(stockDocument.orgId, orgId), inArray(stockDocument.id, docIds)))
			: Promise.resolve([])
	]);

	await fillMissingHashes(files, reader);
	const sameFile = await sameFileElsewhere(orgId, files, reader);
	const docById = new Map(docs.map((d) => [d.id, d]));

	return rows.map((r) => {
		const own = files.filter((f) => f.transactionId === r.id);
		const doc = docById.get(Number(r.documentId));
		const others = [
			...new Map(
				own
					.flatMap((f) => (f.fileHash ? (sameFile.get(f.fileHash) ?? []) : []))
					.filter((o) => o.transactionId !== r.id)
					.map((o) => [o.transactionId, o])
			).values()
		];
		const isCash = r.methodKind === 'cash';
		const mine = Boolean(viewer.id) && r.createdBy === viewer.id;
		const flags = {
			/** A transfer or cheque with nothing to check it by. */
			noFile: !own.length && !isCash,
			/** The very same file is on another payment. */
			sameFile: others.length > 0,
			/** The day it says the money moved is after the day it was typed in. */
			futureDate: r.occurredOn > dayOf(r.createdAt)
		};
		return {
			...r,
			documentId: doc?.id ?? null,
			documentNumber: doc ? (doc.number ?? `#${doc.id}`) : null,
			documentType: doc?.type ?? null,
			files: own.map((f) => ({ fileName: f.fileName, mimeType: f.mimeType })),
			fileCount: own.length,
			sameFileAs: others,
			flags,
			warnings: Object.values(flags).filter(Boolean).length,
			mine,
			/** This viewer may decide it: waiting, and not their own (unless they hold everything). */
			canDecide: r.status === 'recorded' && (!mine || viewer.isSuperAdmin)
		};
	});
}
export type ReviewRow = Awaited<ReturnType<typeof reviewRows>>[number];

const dayOf = (d: Date) =>
	new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Addis_Ababa' }).format(d);

/** Files uploaded before fingerprints were kept: read back from the store and fingerprinted once. */
async function fillMissingHashes(
	files: { id: number; fileName: string; fileHash: string | null }[],
	writer: Reader
) {
	for (const f of files) {
		if (f.fileHash) continue;
		const path = resolveStoredFile(f.fileName);
		if (!path) continue;
		try {
			f.fileHash = createHash('sha256')
				.update(await readFile(path))
				.digest('hex');
		} catch {
			continue; // Not on this machine's store (a seeded file): nothing to compare.
		}
		await writer
			.update(transactionAttachment)
			.set({ fileHash: f.fileHash })
			.where(eq(transactionAttachment.id, f.id));
	}
}

/** Every payment of this business carrying each of these files, voided and rejected ones too. */
async function sameFileElsewhere(
	orgId: number,
	files: { fileHash: string | null }[],
	reader: Reader
) {
	const hashes = [...new Set(files.map((f) => f.fileHash).filter((h): h is string => !!h))];
	const found = new Map<
		string,
		{ transactionId: number; status: string; occurredOn: string; rejected: boolean }[]
	>();
	if (!hashes.length) return found;
	const rows = await reader
		.select({
			fileHash: transactionAttachment.fileHash,
			transactionId: transactions.id,
			status: transactions.status,
			occurredOn: transactions.occurredOn,
			rejectedAt: transactions.rejectedAt
		})
		.from(transactionAttachment)
		.innerJoin(transactions, eq(transactions.id, transactionAttachment.transactionId))
		.where(
			and(
				eq(transactionAttachment.orgId, orgId),
				inArray(transactionAttachment.fileHash, hashes),
				isNull(transactionAttachment.deletedAt),
				isNull(transactions.deletedAt)
			)
		);
	for (const r of rows) {
		const list = found.get(r.fileHash!) ?? [];
		list.push({
			transactionId: r.transactionId,
			status: r.status,
			occurredOn: r.occurredOn,
			rejected: r.rejectedAt !== null
		});
		found.set(r.fileHash!, list);
	}
	return found;
}

// ── Deciding ──────────────────────────────────────────────────────────────────────────────────

type Decider = AuditRequest & { locals: { user?: { id: string } | null; isSuperAdmin?: boolean } };

/** The waiting payments among `ids` this person may decide: this business's, in their branches. */
async function decidable(tx: Tx, orgId: number, scope: Scope, ids: number[], event: Decider) {
	if (!ids.length) return [];
	const userId = event.locals.user?.id;
	return tx
		.select()
		.from(transactions)
		.where(
			and(
				eq(transactions.orgId, orgId),
				inArray(transactions.id, ids),
				isNull(transactions.deletedAt),
				eq(transactions.status, 'recorded'),
				scopeWhere(scope, transactions.branchId),
				// Not your own, unless you hold everything.
				event.locals.isSuperAdmin || !userId
					? undefined
					: or(isNull(transactions.createdBy), ne(transactions.createdBy, userId))
			)
		)
		.for('update');
}

/** Marks the payments verified. Returns how many; any not waiting, or the viewer's own, are skipped. */
export async function verifyPayments(
	tx: Tx,
	event: Decider,
	input: { orgId: number; scope: Scope; ids: number[] }
) {
	const rows = await decidable(tx, input.orgId, input.scope, input.ids, event);
	const now = new Date();
	for (const row of rows) {
		const after = {
			status: 'verified' as const,
			verifiedBy: event.locals.user?.id ?? null,
			verifiedAt: now
		};
		await tx.update(transactions).set(after).where(eq(transactions.id, row.id));
		await recordAudit(tx, event, {
			table: 'transactions',
			recordId: row.id,
			action: 'update',
			before: row,
			after
		});
	}
	return rows.length;
}

/**
 * The money never arrived (or not as much): the payment is voided with the reason, so it stops
 * counting — a sale it paid for shows as unpaid again, and a customer's balance goes back up.
 */
export async function rejectPayment(
	tx: Tx,
	event: Decider,
	input: { orgId: number; scope: Scope; id: number; reason: string }
) {
	const [row] = await decidable(tx, input.orgId, input.scope, [input.id], event);
	if (!row) return false;
	if (await closedReason(input.orgId, row.occurredOn, tx)) return false;
	if (voidBlocker(row)) return false;
	const after = {
		status: 'void' as const,
		voidReason: m.sales_review_rejected_reason({ reason: input.reason }).slice(0, 255),
		rejectedBy: event.locals.user?.id ?? null,
		rejectedAt: new Date(),
		updatedBy: event.locals.user?.id ?? null
	};
	await tx.update(transactions).set(after).where(eq(transactions.id, row.id));
	await recordAudit(tx, event, {
		table: 'transactions',
		recordId: row.id,
		action: 'update',
		before: row,
		after
	});
	// A rejected deposit slip: the money never left the drawer either; and so on.
	await afterVoid(tx, event, row, input.reason);
	// Whoever recorded it hears why, so the money can be chased or the entry put right.
	await notify(
		tx,
		input.orgId,
		[row.createdBy],
		{
			kind: 'payment.rejected',
			params: {
				amount: row.amount,
				date: row.occurredOn,
				reason: input.reason.slice(0, 255),
				by: await nameOf(tx, event.locals.user?.id)
			},
			href: `/dashboard/transactions/${row.id}`
		},
		event.locals.user?.id
	);
	return true;
}
