/**
 * Enkutatash's "Quick seller": a role that can open the Quick store, add items and sell, and
 * nothing else — plus one person in it. Safe to run twice: the role and person are reused, and
 * the password is made (and printed) only when the person is new.
 *
 *   node --env-file=.env bundle.mjs --yes      (bundled, on the server)
 */
import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { hashPassword } from 'better-auth/crypto';
import { db } from '$lib/server/db';
import {
	account,
	organization,
	permissions,
	rolePermissions,
	roles,
	user
} from '$lib/server/db/schema';
import { ENKUTATASH, ENKUTATASH_OWNER } from './seed/enkutatash';
import { makePassword } from './seed/helpers';

const EMAIL = 'sales@enkutatash.example.com';
const ROLE = 'Quick seller';
// Open the Quick store and sell; add an item (and the count it starts with); nothing to see of
// buying prices, profit, reports, money or settings.
const GRANTS = ['sales.record', 'items.manage', 'stock.post', 'sales.remove'];

if (!process.argv.includes('--yes')) {
	console.error('This changes the live Enkutatash shop. Re-run with --yes to confirm.');
	process.exit(1);
}

const [owner] = await db
	.select({ orgId: user.orgId, branchId: user.branchId })
	.from(user)
	.innerJoin(organization, eq(organization.id, user.orgId))
	.where(and(eq(user.email, ENKUTATASH_OWNER), eq(organization.name, ENKUTATASH)));
if (!owner) throw new Error(`No ${ENKUTATASH} owner in this database.`);

let [role] = await db
	.select({ id: roles.id })
	.from(roles)
	.where(and(eq(roles.orgId, owner.orgId), eq(roles.name, ROLE)));
if (!role) {
	[role] = await db
		.insert(roles)
		.values({
			orgId: owner.orgId,
			name: ROLE,
			description: 'Sells and adds items in the Quick store, and nothing else'
		})
		.$returningId();
}
const perms = await db
	.select({ id: permissions.id, name: permissions.name })
	.from(permissions)
	.where(inArray(permissions.name, GRANTS));
if (perms.length !== GRANTS.length) throw new Error('A permission is missing from this database.');
await db
	.insert(rolePermissions)
	.ignore()
	.values(perms.map((p) => ({ roleId: role.id, permissionId: p.id })));

const [have] = await db.select({ id: user.id }).from(user).where(eq(user.email, EMAIL));
if (have) {
	console.log('Already there:', EMAIL);
} else {
	const password = makePassword();
	const id = randomUUID().replace(/-/g, '');
	await db.insert(user).values({
		id,
		name: 'Enkutatash Sales',
		email: EMAIL,
		emailVerified: true,
		orgId: owner.orgId,
		roleId: role.id,
		branchId: owner.branchId,
		role: 'user'
	});
	await db.insert(account).values({
		id: randomUUID().replace(/-/g, ''),
		accountId: id,
		providerId: 'credential',
		userId: id,
		password: await hashPassword(password)
	});
	console.log(`CREATED ${EMAIL} ${password}`);
}
process.exit(0);
