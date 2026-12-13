import { superValidate } from 'sveltekit-superforms';
import { zod4 } from 'sveltekit-superforms/adapters';
import { hasPermission, requirePermission } from '@nahu/admin-kit/server/permissions';
import { localToday } from '@nahu/admin-kit/time';
import { formatETB } from '@nahu/admin-kit/global';
import { db } from '$lib/server/db';
import { orgIdOf } from '$lib/server/tenant';
import { hasFeature } from '$lib/server/features';
import { branchOptions } from '$lib/server/options';
import { methodBalances, moveMoney, overdrawn } from '$lib/server/balances';
import { addAttachment } from '$lib/server/transactions';
import { attemptForm, invalidForm } from '$lib/server/actions';
import { moveSchema } from '$lib/schemas/balances';
import { m } from '$lib/paraglide/messages.js';
import type { Actions, PageServerLoad } from './$types';

/** What each payment method holds today, and moving money between them. */
export const load: PageServerLoad = async ({ locals }) => {
	const orgId = orgIdOf(locals);
	const today = localToday();
	const [balances, branches, moveForm] = await Promise.all([
		methodBalances(orgId, today),
		branchOptions(orgId),
		superValidate({ occurredOn: today }, zod4(moveSchema), { errors: false })
	]);
	return {
		today,
		balances,
		overdrawn: overdrawn(balances).map((b) => b.name),
		// Nobody has said what any method held to start with: the balances are only movements.
		noOpening: balances.every((b) => !b.openingBalance && !b.openingDate),
		methods: balances.filter((b) => b.isActive).map((b) => ({ value: b.id, name: b.name })),
		branches: hasFeature(locals, 'branches') ? branches : [],
		moveForm,
		canMove: hasPermission(locals, 'transactions.manage'),
		canSetOpening: hasPermission(locals, 'settings.manage')
	};
};

export const actions: Actions = {
	/** Money moved from one method to another, with its slip if there is one. */
	move: async (event) => {
		requirePermission(event.locals, 'transactions.manage');
		const orgId = orgIdOf(event.locals);
		const form = await superValidate(event.request, zod4(moveSchema));
		if (!form.valid) return invalidForm(form);
		const { file, ...input } = form.data;

		return attemptForm(form, async () => {
			const moved = await db.transaction(async (tx) => {
				const result = await moveMoney(tx, event, orgId, input);
				if (file) {
					await addAttachment(tx, {
						orgId,
						transactionId: result.outId,
						file,
						userId: event.locals.user?.id
					});
				}
				return result;
			});
			return m.balances_moved({ amount: formatETB(input.amount), from: moved.from, to: moved.to });
		});
	}
};
