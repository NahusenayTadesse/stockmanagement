/**
 * Enkutatash's own bank accounts, for the Quick store's "Which account?" list, and the seller's
 * right to undo their own sales. Safe to run twice: an account is found by its name and updated.
 *
 *   node --env-file=.env bundle.mjs --yes      (bundled, on the server)
 */
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '$lib/server/db';
import {
	organization,
	paymentMethod,
	permissions,
	rolePermissions,
	roles,
	user
} from '$lib/server/db/schema';
import { ENKUTATASH, ENKUTATASH_OWNER } from './seed/enkutatash';

const HOLDER = 'Eyoel Abrham Talargie';
const ACCOUNTS = [
	{
		name: 'Commercial Bank of Ethiopia (CBE)',
		kind: 'bank' as const,
		number: '1000137145832',
		order: 1
	},
	{ name: 'Telebirr', kind: 'mobile_money' as const, number: '0909616129', order: 2 }
];

if (!process.argv.includes('--yes')) {
	console.error('This changes the live Enkutatash shop. Re-run with --yes to confirm.');
	process.exit(1);
}
const [owner] = await db
	.select({ orgId: user.orgId })
	.from(user)
	.innerJoin(organization, eq(organization.id, user.orgId))
	.where(and(eq(user.email, ENKUTATASH_OWNER), eq(organization.name, ENKUTATASH)));
if (!owner) throw new Error(`No ${ENKUTATASH} owner in this database.`);
const orgId = owner.orgId;

for (const a of ACCOUNTS) {
	const fields = {
		kind: a.kind,
		accountNumber: a.number,
		accountHolder: HOLDER,
		sortOrder: a.order,
		status: true
	};
	const [have] = await db
		.select({ id: paymentMethod.id })
		.from(paymentMethod)
		.where(
			and(
				eq(paymentMethod.orgId, orgId),
				eq(paymentMethod.name, a.name),
				isNull(paymentMethod.deletedAt)
			)
		);
	if (have) {
		await db.update(paymentMethod).set(fields).where(eq(paymentMethod.id, have.id));
		console.log('updated', a.name);
	} else {
		await db.insert(paymentMethod).values({ orgId, name: a.name, ...fields });
		console.log('added', a.name);
	}
}

const [role] = await db
	.select({ id: roles.id })
	.from(roles)
	.where(and(eq(roles.orgId, orgId), eq(roles.name, 'Quick seller')));
const [remove] = await db
	.select({ id: permissions.id })
	.from(permissions)
	.where(inArray(permissions.name, ['sales.remove']));
if (role && remove) {
	await db.insert(rolePermissions).ignore().values({ roleId: role.id, permissionId: remove.id });
	console.log('Quick seller may undo their own sales');
} else console.log('SKIPPED the undo right: role or permission missing', { role, remove });
process.exit(0);
