/**
 * What else changes when a transaction is voided — whatever screen voided it (the transaction's
 * page, Expenses, Check receipts). Called in the same database transaction as the void.
 *
 * - a transfer's other half is voided too: money that never left one method never arrived in
 *   the other;
 * - a tax payment's withholding goes back on the list owed to the tax office;
 * - a payment to a staff member puts what it paid back on their owed list;
 * - a commission payment makes what it paid owed to the sales person again.
 */
import type { AuditRequest } from '@nahu/admin-kit/server/audit';
import type { Tx } from '$lib/server/stock/ledger';
import { voidTransferPartner } from '$lib/server/balances';
import { releaseRemittance } from '$lib/server/taxOwed';
import { releaseReimbursement } from '$lib/server/reimbursements';
import { releaseCommission } from '$lib/server/commissions';

export async function afterVoid(
	tx: Tx,
	event: AuditRequest,
	txn: { id: number; purpose: string; transferId: number | null },
	reason: string
) {
	if (txn.purpose === 'transfer') await voidTransferPartner(tx, event, txn, reason);
	if (txn.purpose === 'tax') await releaseRemittance(tx, event, txn.id);
	if (txn.purpose === 'reimbursement') await releaseReimbursement(tx, event, txn.id);
	if (txn.purpose === 'commission') await releaseCommission(tx, event, txn.id);
}

export { voidBlocker } from '$lib/server/voidRules';
