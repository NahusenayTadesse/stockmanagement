/**
 * Enkutatash: a small electronics shop — chargers, cables, earphones, power banks, memory cards —
 * with one counter and one person at it. The best case for the Quick store: a short list of things
 * with a count and a price each, sold over the counter for cash or by bank transfer, from a phone.
 *
 * Set up as the "A small shop" preset answers it, with barcodes on (these things come with them):
 * only the Quick store and what it needs. Left empty on purpose: no items, no stock, no sales —
 * the owner adds their own in the Quick store.
 *
 * Every account gets its own password, made up when the business is built and handed back in
 * `enkutatashAccounts`, for the seed to write to a local file.
 */
import { featureChoices, suggestFeatures } from '@nahu/admin-kit/features';
import { FEATURES, QUESTIONS } from '$lib/features';
import { addUser, createBusiness, makePassword, type Business } from './helpers';
import type { Tx } from '$lib/server/stock/post';

export const ENKUTATASH = 'Enkutatash';
export const ENKUTATASH_OWNER = 'owner@enkutatash.example.com';

/** Who can sign in, filled in when the business is built. */
export const enkutatashAccounts: {
	name: string;
	email: string;
	role: string;
	branch: string;
	title: string;
	password: string;
}[] = [];

/** What the setup questions would answer for this shop: the small-shop preset, plus barcodes. */
const kind = QUESTIONS.find((q) => q.id === 'kind')!.options.find((o) => o.value === 'simple')!;
const answers = { kind: 'simple', ...kind.answers, goods: ['barcodes'] };

export async function seedEnkutatash(tx: Tx): Promise<Business> {
	enkutatashAccounts.length = 0;
	const on = suggestFeatures(FEATURES, QUESTIONS, answers);
	const biz = await createBusiness(tx, {
		name: ENKUTATASH,
		tin: '',
		phone: '',
		address: '',
		main: {
			name: 'Merkato',
			code: 'MER',
			address: '',
			phone: '',
			store: 'Shop'
		},
		settings: {
			features: featureChoices(FEATURES, on),
			setupAnswers: answers
		}
	});

	const staff = [
		{
			key: 'owner',
			name: 'Enkutatash Owner',
			email: ENKUTATASH_OWNER,
			role: 'Owner',
			title: 'Owner'
		},
		{
			key: 'seller',
			name: 'Enkutatash Seller',
			email: 'seller@enkutatash.example.com',
			role: 'Cashier',
			title: 'Seller at the counter'
		}
	];
	for (const s of staff) {
		const password = makePassword();
		await addUser(tx, biz, {
			key: s.key,
			name: s.name,
			email: s.email,
			role: s.role,
			branch: 'MER',
			password
		});
		enkutatashAccounts.push({
			name: s.name,
			email: s.email,
			role: s.role,
			branch: 'Merkato',
			title: s.title,
			password
		});
	}

	return biz;
}
