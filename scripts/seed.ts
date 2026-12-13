/**
 * Demo businesses for trying the system: a hardware store and a tech store, each with branches,
 * staff on different roles, a catalogue, and a few months of receipts, transfers, sales,
 * write-offs and drafts — and a third that never paid after its trial, to show what a blocked
 * business sees. Also the platform's own data: packages, the site admin (`SITE_ADMIN_EMAIL`, or
 * admin@digitalconstruct.io), demo bank accounts, and each business's subscription.
 *
 *   npm run db:seed -- --yes            adds whichever of them is missing
 *   npm run db:seed -- --yes --fresh    removes them and builds them again
 *   npm run db:seed -- --yes --only=yoni  just one of them (hardware, tech, lapsed, yoni)
 *
 * Yoni Mobile's staff get passwords of their own, made up when it is built and written to
 * `docs/yoni-mobile/accounts.json` (git-ignored; `YONI_ACCOUNTS_FILE` to change). Rebuilding it
 * makes new ones.
 *
 * Touches only the businesses it creates, by their owner's email. Refuses to run against anything but a
 * local database unless ALLOW_REMOTE_SEED=yes.
 */
import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import { eq, inArray } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/mysql2';
import * as schema from '$lib/server/db/schema';
import { seedPaymentMethods, seedPermissions } from '$lib/server/seedPermissions';
import {
	businessExists,
	openingBalances,
	PASSWORD,
	removeBusiness,
	type Business
} from './seed/helpers';
import { HARDWARE, seedHardware } from './seed/hardware';
import { seedTech, TECH } from './seed/tech';
import { seedYoni, YONI, YONI_OWNER, yoniAccounts } from './seed/yoni';
import {
	LAPSED,
	LAPSED_OWNER,
	seedBilling,
	seedLapsed,
	seedPlatform,
	type DemoBilling
} from './seed/billing';
import type { Tx } from '$lib/server/stock/post';

const url = process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL is not set.');
	process.exit(1);
}

const host = new URL(url.replace(/^mysql:\/\//, 'http://')).hostname;
if (!['localhost', '127.0.0.1', '::1'].includes(host) && process.env.ALLOW_REMOTE_SEED !== 'yes') {
	console.error(
		`Refusing to seed a non-local database (${host}). Set ALLOW_REMOTE_SEED=yes to override.`
	);
	process.exit(1);
}
if (!process.argv.includes('--yes')) {
	console.error(`This writes demo businesses into ${host}. Re-run with --yes to confirm.`);
	process.exit(1);
}
const fresh = process.argv.includes('--fresh');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice('--only='.length);

const pool = mysql.createPool(url);
const db = drizzle(pool, { schema, mode: 'default' });

/**
 * Each demo business, known by its owner's email: the one thing its owner cannot rename. The last
 * column is what its subscription shows: paid up, late, or blocked after an unpaid trial.
 */
const ALL: [string, string, (tx: Tx) => Promise<Business>, DemoBilling, string][] = [
	[HARDWARE, 'dawit@hardware.example.com', seedHardware, 'active', 'hardware'],
	[TECH, 'samuel@tech.example.com', seedTech, 'due', 'tech'],
	[LAPSED, LAPSED_OWNER, seedLapsed, 'lapsed', 'lapsed'],
	[YONI, YONI_OWNER, seedYoni, 'active', 'yoni']
];
const BUSINESSES = only ? ALL.filter(([, , , , key]) => key === only) : ALL;
if (!BUSINESSES.length) {
	console.error(
		`No demo business called "${only}". Choose from: ${ALL.map((b) => b[4]).join(', ')}.`
	);
	process.exit(1);
}

try {
	// Roles are granted from the permissions table, so it must be current first.
	await seedPermissions(db);
	await seedPaymentMethods(db);

	// The platform itself: packages to subscribe to, the site admin, where transfers are paid.
	const platform = await seedPlatform(db);
	if (platform.packages) console.log(`✓ ${platform.packages} packages`);
	if (platform.bankAccounts) console.log(`✓ ${platform.bankAccounts} demo bank accounts`);
	console.log(
		platform.siteAdmin === 'exists'
			? `• site admin ${platform.email}: already there`
			: `✓ site admin ${platform.email} (${platform.siteAdmin})`
	);

	for (const [name, ownerEmail, build] of BUSINESSES) {
		// One transaction per business: a failure leaves no half-built one behind.
		const built = await db.transaction(async (tx) => {
			if (fresh) await removeBusiness(tx, ownerEmail);
			else if (await businessExists(tx, ownerEmail)) return null;
			const biz = await build(tx);
			// Last: the balances follow every payment the business was given above.
			await openingBalances(tx, biz);
			return biz;
		});

		if (!built) {
			console.log(`• ${name}: already there (use --fresh to rebuild)`);
			continue;
		}
		console.log(`✓ ${name}: ${built.items.size} items, ${built.locations.size} locations`);

		// Written once the business is committed, so the file never lists passwords that are not
		// in the database.
		if (name === YONI) {
			const file = process.env.YONI_ACCOUNTS_FILE ?? 'docs/yoni-mobile/accounts.json';
			fs.mkdirSync(path.dirname(file), { recursive: true });
			fs.writeFileSync(
				file,
				JSON.stringify(
					{ business: YONI, createdOn: new Date().toISOString(), accounts: yoniAccounts },
					null,
					'\t'
				)
			);
			console.log(`  ${yoniAccounts.length} Yoni Mobile accounts and passwords written to ${file}`);
		}
	}

	// Subscriptions are reset on every run: they are dated from today, and a demo store that
	// stayed "three days late" for a month would have blocked itself.
	for (const [name, ownerEmail, , billing] of BUSINESSES) {
		if (await seedBilling(db, ownerEmail, billing))
			console.log(`✓ ${name}: subscription ${billing}`);
	}

	const owners = await db
		.select({ orgId: schema.user.orgId })
		.from(schema.user)
		.where(
			inArray(
				schema.user.email,
				BUSINESSES.map(([, email]) => email)
			)
		);
	const people = await db
		.select({ email: schema.user.email, role: schema.roles.name, org: schema.organization.name })
		.from(schema.user)
		.innerJoin(schema.roles, eq(schema.roles.id, schema.user.roleId))
		.innerJoin(schema.organization, eq(schema.organization.id, schema.user.orgId))
		.where(
			inArray(
				schema.organization.id,
				owners.map((o) => o.orgId)
			)
		);
	console.log(`\nSign in with password ${PASSWORD} (Yoni Mobile: see its accounts file):`);
	for (const p of people) console.log(`  ${p.email.padEnd(32)} ${p.role.padEnd(12)} ${p.org}`);
} finally {
	await pool.end();
}
