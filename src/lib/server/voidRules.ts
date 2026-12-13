import { m } from '$lib/paraglide/messages.js';

/**
 * Why a transaction may not be voided or changed on its own: the withholding on it was already
 * paid to the tax office, or the staff member who paid it was already paid back. That payment is
 * voided first.
 */
export function voidBlocker(txn: { remittanceId: number | null; reimbursementId: number | null }) {
	if (txn.remittanceId) return m.tax_void_remitted_first({ id: txn.remittanceId });
	if (txn.reimbursementId) return m.reimburse_void_paid_first({ id: txn.reimbursementId });
	return null;
}
