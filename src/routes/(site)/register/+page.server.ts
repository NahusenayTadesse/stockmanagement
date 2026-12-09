import { eq } from 'drizzle-orm';
import { message, setError, superValidate } from 'sveltekit-superforms';
import { zod4 } from 'sveltekit-superforms/adapters';
import { redirect } from 'sveltekit-flash-message/server';

import { auth } from '$lib/server/auth';
import { db } from '$lib/server/db';
import { organization, user } from '$lib/server/db/schema';
import { createOrganization } from '$lib/server/seedPermissions';
import {
	packageOnSale,
	packagesOnSale,
	startSubscription
} from '$lib/server/billing/subscriptions';
import { registerSchema } from '$lib/schemas/auth';
import type { Actions, PageServerLoad } from './$types';
import { m } from '$lib/paraglide/messages.js';
import { invalidForm, refuseForm } from '$lib/server/actions';

export const load: PageServerLoad = async (event) => {
	if (event.locals.user) redirect(302, event.locals.siteAdmin ? '/admin' : '/dashboard');

	const packages = await packagesOnSale();
	// The package the visitor clicked on the pricing page, else the one marked most popular.
	const wanted = event.url.searchParams.get('package');
	const chosen =
		packages.find((p) => p.slug === wanted) ?? packages.find((p) => p.isFeatured) ?? packages[0];

	return {
		packages,
		form: await superValidate({ packageId: chosen?.id }, zod4(registerSchema), { errors: false })
	};
};

export const actions: Actions = {
	/**
	 * A new business, its owner and its subscription, together. The owner gets the organization's
	 * owner role, which holds every permission; everyone else is added by them from the Users
	 * screen. The business starts on the chosen package's free trial and can work at once.
	 *
	 * The organization is made first, in a transaction, because the user row needs its id and role.
	 * If creating the account then fails, the organization is removed again rather than left
	 * behind with nobody able to sign in to it.
	 */
	register: async (event) => {
		const form = await superValidate(event.request, zod4(registerSchema));
		if (!form.valid) return invalidForm(form);

		const { packageId, business, tin, phone, name, email, password } = form.data;

		const pkg = await packageOnSale(packageId);
		if (!pkg) return refuseForm(form, m.billing_package_gone(), { field: 'packageId' });

		const [taken] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
		if (taken) {
			setError(form, 'email', m.admin_register_email_taken());
			return message(
				form,
				{ type: 'error', text: m.admin_register_email_taken() },
				{ status: 409 }
			);
		}

		const created = await db.transaction(async (tx) => {
			const org = await createOrganization(tx, { name: business, tin, phone });
			await startSubscription(tx, org.orgId, pkg.id);
			return org;
		});

		try {
			// Through better-auth so the password is hashed the one way the system knows. Signs the
			// new owner in: the session cookie comes back through the SvelteKit cookies plugin.
			await auth.api.signUpEmail({
				body: {
					name,
					email,
					password,
					orgId: created.orgId,
					roleId: created.ownerRoleId,
					branchId: created.branchId
				},
				headers: event.request.headers
			});
		} catch (err) {
			console.error('registration failed', err);
			// Its subscription goes with it: `org_id` cascades.
			await db.delete(organization).where(eq(organization.id, created.orgId));
			return message(form, { type: 'error', text: m.admin_register_failed() }, { status: 500 });
		}

		// First the setup questions, so the app opens with only what the business uses; they lead
		// on to the welcome tour (the menu, the help button and the getting-started guide).
		redirect(
			'/dashboard/setup',
			{
				type: 'success',
				message: m.billing_register_welcome({ business, days: pkg.trialDays, package: pkg.name })
			},
			event.cookies
		);
	}
};
