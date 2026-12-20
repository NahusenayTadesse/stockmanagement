/**
 * Keeping the lists behind commission: sales people, promo codes, rates and monthly bonuses.
 * Every write is the business's own (`orgId` on every match) and audited.
 */
import { and, eq, isNull, ne } from 'drizzle-orm';
import { recordAudit, type AuditRequest } from '@nahu/admin-kit/server/audit';
import { WriteRefused } from '@nahu/admin-kit/server/childCrud';
import type { Tx } from '$lib/server/stock/ledger';
import {
	category,
	commissionRule,
	customer,
	commissionTier,
	item,
	promoCode,
	salesPerson,
	stockDocument,
	user
} from '$lib/server/db/schema';
import { normalCode, type CommissionSettings } from '$lib/commissions';
import type { z } from 'zod/v4';
import type { promoCodeSave, ruleSave, salesPersonSave, tierSave } from '$lib/schemas/commissions';
import { m } from '$lib/paraglide/messages.js';

const actor = (event: AuditRequest) => event.locals.user?.id ?? null;

/** Refuses a code already used by another of the business's codes. */
async function codeFree(tx: Tx, orgId: number, code: string, exceptId = 0) {
	const [taken] = await tx
		.select({ id: promoCode.id })
		.from(promoCode)
		.where(
			and(
				eq(promoCode.orgId, orgId),
				eq(promoCode.code, code),
				isNull(promoCode.deletedAt),
				exceptId ? ne(promoCode.id, exceptId) : undefined
			)
		);
	if (taken) throw new WriteRefused('code', m.commission_v_code_taken({ code }));
}

/** Adds or changes a sales person. A new one may get a code and their own rate at once. */
export async function savePerson(
	tx: Tx,
	event: AuditRequest,
	orgId: number,
	data: z.infer<typeof salesPersonSave>,
	settings: CommissionSettings,
	today: string
) {
	let name = data.name;
	const userId: string | null = data.userId || null;
	if (userId) {
		if (!settings.staff) throw new WriteRefused('userId', m.commission_v_no_staff());
		const [u] = await tx
			.select({ name: user.name })
			.from(user)
			.where(and(eq(user.id, userId), eq(user.orgId, orgId), isNull(user.deletedAt)));
		if (!u) throw new WriteRefused('userId', m.commission_v_pick_staff());
		name ||= u.name;
		const [already] = await tx
			.select({ id: salesPerson.id })
			.from(salesPerson)
			.where(
				and(
					eq(salesPerson.orgId, orgId),
					eq(salesPerson.userId, userId),
					isNull(salesPerson.deletedAt),
					data.id ? ne(salesPerson.id, data.id) : undefined
				)
			);
		if (already) throw new WriteRefused('userId', m.commission_v_staff_taken({ name }));
	} else if (!settings.outsiders) {
		throw new WriteRefused('userId', m.commission_v_no_outsiders());
	}

	const values = {
		name,
		userId,
		phone: data.phone || null,
		monthlyTarget: data.monthlyTarget,
		tin: data.tin || null,
		note: data.note || null,
		isActive: data.isActive
	};

	if (data.id) {
		const [before] = await tx
			.select()
			.from(salesPerson)
			.where(and(eq(salesPerson.id, data.id), eq(salesPerson.orgId, orgId)));
		if (!before || before.deletedAt) throw new WriteRefused(null, m.commission_err_no_person());
		await tx
			.update(salesPerson)
			.set({ ...values, updatedBy: actor(event) })
			.where(eq(salesPerson.id, data.id));
		await recordAudit(tx, event, {
			table: 'sales_person',
			recordId: data.id,
			action: 'update',
			before,
			after: values
		});
		return { id: data.id, name };
	}

	const code = data.code ? normalCode(data.code) : '';
	if (code) await codeFree(tx, orgId, code);
	const [row] = await tx
		.insert(salesPerson)
		.values({ ...values, orgId, createdBy: actor(event) })
		.$returningId();
	await recordAudit(tx, event, {
		table: 'sales_person',
		recordId: row.id,
		action: 'create',
		after: values
	});
	if (code) {
		await tx.insert(promoCode).values({
			orgId,
			code,
			salesPersonId: row.id,
			discountPercent: data.codeDiscount || null,
			createdBy: actor(event)
		});
	}
	if (data.rate !== null && data.rate !== undefined) {
		await tx.insert(commissionRule).values({
			orgId,
			salesPersonId: row.id,
			basis: 'sale',
			rate: data.rate,
			validFrom: today,
			createdBy: actor(event)
		});
	}
	return { id: row.id, name };
}

/** Adds or changes a promo code. */
export async function saveCode(
	tx: Tx,
	event: AuditRequest,
	orgId: number,
	data: z.infer<typeof promoCodeSave>
) {
	const code = normalCode(data.code);
	await codeFree(tx, orgId, code, data.id);
	if (data.salesPersonId) {
		const [p] = await tx
			.select({ id: salesPerson.id })
			.from(salesPerson)
			.where(
				and(
					eq(salesPerson.id, data.salesPersonId),
					eq(salesPerson.orgId, orgId),
					isNull(salesPerson.deletedAt)
				)
			);
		if (!p) throw new WriteRefused('salesPersonId', m.commission_err_no_person());
	}
	if (data.validFrom && data.validTo && data.validFrom > data.validTo) {
		throw new WriteRefused('validTo', m.commission_v_dates());
	}
	const values = {
		code,
		salesPersonId: data.salesPersonId || null,
		discountPercent: data.discountPercent || null,
		validFrom: data.validFrom || null,
		validTo: data.validTo || null,
		maxUses: data.maxUses,
		note: data.note || null,
		isActive: data.isActive
	};
	if (data.id) {
		const [before] = await tx
			.select()
			.from(promoCode)
			.where(and(eq(promoCode.id, data.id), eq(promoCode.orgId, orgId)));
		if (!before || before.deletedAt) throw new WriteRefused(null, m.commission_v_code_gone());
		await tx
			.update(promoCode)
			.set({ ...values, updatedBy: actor(event) })
			.where(eq(promoCode.id, data.id));
		await recordAudit(tx, event, {
			table: 'promo_code',
			recordId: data.id,
			action: 'update',
			before,
			after: values
		});
		return { id: data.id, code };
	}
	const [row] = await tx
		.insert(promoCode)
		.values({ ...values, orgId, createdBy: actor(event) })
		.$returningId();
	await recordAudit(tx, event, {
		table: 'promo_code',
		recordId: row.id,
		action: 'create',
		after: values
	});
	return { id: row.id, code };
}

/** Adds or changes a commission rate. */
export async function saveRule(
	tx: Tx,
	event: AuditRequest,
	orgId: number,
	data: z.infer<typeof ruleSave>
) {
	if (data.salesPersonId) {
		const [p] = await tx
			.select({ id: salesPerson.id })
			.from(salesPerson)
			.where(and(eq(salesPerson.id, data.salesPersonId), eq(salesPerson.orgId, orgId)));
		if (!p) throw new WriteRefused('salesPersonId', m.commission_err_no_person());
	}
	if (data.scope === 'item') {
		const [it] = await tx
			.select({ id: item.id })
			.from(item)
			.where(and(eq(item.id, data.itemId), eq(item.orgId, orgId)));
		if (!it) throw new WriteRefused('itemId', m.commission_v_item());
	}
	if (data.scope === 'category') {
		const [c] = await tx
			.select({ id: category.id })
			.from(category)
			.where(and(eq(category.id, data.categoryId), eq(category.orgId, orgId)));
		if (!c) throw new WriteRefused('categoryId', m.commission_v_category());
	}
	const values = {
		salesPersonId: data.salesPersonId || null,
		itemId: data.scope === 'item' ? data.itemId : null,
		categoryId: data.scope === 'category' ? data.categoryId : null,
		basis: data.basis,
		rate: data.basis === 'none' ? 0 : data.rate,
		validFrom: data.validFrom || null,
		validTo: data.validTo || null,
		note: data.note || null,
		isActive: data.isActive
	};
	if (data.id) {
		const [before] = await tx
			.select()
			.from(commissionRule)
			.where(and(eq(commissionRule.id, data.id), eq(commissionRule.orgId, orgId)));
		if (!before || before.deletedAt) throw new WriteRefused(null, m.commission_v_rule_gone());
		await tx
			.update(commissionRule)
			.set({ ...values, updatedBy: actor(event) })
			.where(eq(commissionRule.id, data.id));
		await recordAudit(tx, event, {
			table: 'commission_rule',
			recordId: data.id,
			action: 'update',
			before,
			after: values
		});
		return data.id;
	}
	const [row] = await tx
		.insert(commissionRule)
		.values({ ...values, orgId, createdBy: actor(event) })
		.$returningId();
	await recordAudit(tx, event, {
		table: 'commission_rule',
		recordId: row.id,
		action: 'create',
		after: values
	});
	return row.id;
}

/** Adds or changes a monthly bonus tier. */
export async function saveTier(
	tx: Tx,
	event: AuditRequest,
	orgId: number,
	data: z.infer<typeof tierSave>
) {
	if (data.salesPersonId) {
		const [p] = await tx
			.select({ id: salesPerson.id })
			.from(salesPerson)
			.where(and(eq(salesPerson.id, data.salesPersonId), eq(salesPerson.orgId, orgId)));
		if (!p) throw new WriteRefused('salesPersonId', m.commission_err_no_person());
	}
	const values = {
		salesPersonId: data.salesPersonId || null,
		threshold: data.threshold,
		bonusPercent: data.bonusKind === 'percent' ? data.bonus : null,
		bonusAmount: data.bonusKind === 'amount' ? data.bonus : null,
		isActive: data.isActive
	};
	if (data.id) {
		const [before] = await tx
			.select()
			.from(commissionTier)
			.where(and(eq(commissionTier.id, data.id), eq(commissionTier.orgId, orgId)));
		if (!before || before.deletedAt) throw new WriteRefused(null, m.commission_v_rule_gone());
		await tx
			.update(commissionTier)
			.set({ ...values, updatedBy: actor(event) })
			.where(eq(commissionTier.id, data.id));
		await recordAudit(tx, event, {
			table: 'commission_tier',
			recordId: data.id,
			action: 'update',
			before,
			after: values
		});
		return data.id;
	}
	const [row] = await tx
		.insert(commissionTier)
		.values({ ...values, orgId, createdBy: actor(event) })
		.$returningId();
	await recordAudit(tx, event, {
		table: 'commission_tier',
		recordId: row.id,
		action: 'create',
		after: values
	});
	return row.id;
}

/**
 * Takes a rate, a tier or a code away. A code that was used is only switched off: the sales that
 * used it still name it.
 */
export async function removeRow(
	tx: Tx,
	event: AuditRequest,
	orgId: number,
	what: 'rule' | 'tier' | 'code',
	id: number
) {
	const table = what === 'rule' ? commissionRule : what === 'tier' ? commissionTier : promoCode;
	const [before] = await tx
		.select({ id: table.id })
		.from(table)
		.where(and(eq(table.id, id), eq(table.orgId, orgId), isNull(table.deletedAt)));
	if (!before) throw new WriteRefused(null, m.commission_v_rule_gone());
	if (what === 'code') {
		const [used] = await tx
			.select({ id: stockDocument.id })
			.from(stockDocument)
			.where(eq(stockDocument.promoCodeId, id))
			.limit(1);
		// Never used: gone, so the same code can be made again. Used: kept, switched off.
		if (used) {
			await tx
				.update(promoCode)
				.set({ isActive: false, updatedBy: actor(event) })
				.where(eq(promoCode.id, id));
		} else {
			await tx.delete(promoCode).where(eq(promoCode.id, id));
		}
		await recordAudit(tx, event, {
			table: 'promo_code',
			recordId: id,
			action: used ? 'update' : 'delete',
			before,
			after: used ? { isActive: false } : undefined
		});
		return used ? 'off' : 'deleted';
	}
	await tx
		.update(table)
		.set({ deletedAt: new Date(), deletedBy: actor(event), isActive: false })
		.where(eq(table.id, id));
	await recordAudit(tx, event, {
		table: what === 'rule' ? 'commission_rule' : what === 'tier' ? 'commission_tier' : 'promo_code',
		recordId: id,
		action: 'delete',
		before
	});
	return 'deleted';
}

/**
 * A customer who brings friends, made a referrer: a sales person from outside tied to their
 * customer record, with a code of their own to hand out — and their own rate, when given.
 */
export async function makeReferrer(
	tx: Tx,
	event: AuditRequest,
	orgId: number,
	input: { customerId: number; code: string; discountPercent: number | null; rate: number | null },
	settings: CommissionSettings,
	today: string
) {
	if (!settings.outsiders) throw new WriteRefused(null, m.commission_v_no_outsiders());
	const [c] = await tx
		.select({ id: customer.id, name: customer.name, phone: customer.phone, tin: customer.tin })
		.from(customer)
		.where(
			and(eq(customer.id, input.customerId), eq(customer.orgId, orgId), isNull(customer.deletedAt))
		);
	if (!c) throw new WriteRefused(null, m.sales_err_choose_customer());
	const [already] = await tx
		.select({ id: salesPerson.id })
		.from(salesPerson)
		.where(
			and(
				eq(salesPerson.orgId, orgId),
				eq(salesPerson.customerId, c.id),
				isNull(salesPerson.deletedAt)
			)
		);
	if (already) return { id: already.id, name: c.name, created: false };
	return {
		...(await savePersonForCustomer(tx, event, orgId, c, input, today)),
		created: true
	};
}

async function savePersonForCustomer(
	tx: Tx,
	event: AuditRequest,
	orgId: number,
	c: { id: number; name: string; phone: string | null; tin: string | null },
	input: { code: string; discountPercent: number | null; rate: number | null },
	today: string
) {
	const code = normalCode(input.code);
	if (code) await codeFree(tx, orgId, code);
	const values = {
		orgId,
		name: c.name,
		phone: c.phone,
		tin: c.tin,
		customerId: c.id,
		note: m.commission_referrer_note(),
		createdBy: actor(event)
	};
	const [row] = await tx.insert(salesPerson).values(values).$returningId();
	await recordAudit(tx, event, {
		table: 'sales_person',
		recordId: row.id,
		action: 'create',
		after: values
	});
	if (code) {
		await tx.insert(promoCode).values({
			orgId,
			code,
			salesPersonId: row.id,
			discountPercent: input.discountPercent || null,
			createdBy: actor(event)
		});
	}
	if (input.rate !== null && input.rate !== undefined) {
		await tx.insert(commissionRule).values({
			orgId,
			salesPersonId: row.id,
			basis: 'sale',
			rate: input.rate,
			validFrom: today,
			createdBy: actor(event)
		});
	}
	return { id: row.id, name: c.name };
}
