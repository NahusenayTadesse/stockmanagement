/**
 * The banks and mobile-money wallets a customer can pay by transfer, for the Quick store's "which
 * bank" picker. The most used come first; the rest follow in the order the banks opened. A bank
 * becomes one of the business's payment methods (named as below, kind `bank` or `mobile_money`)
 * the first time a sale is paid into it, so each has its own balance in the money book.
 *
 * Client-safe: the phone shows the list with no connection, the server checks a code against it.
 */
export type Bank = {
	value: string;
	name: string;
	/** A wallet is `mobile_money`; a bank, `bank`. */
	kind: 'bank' | 'mobile_money';
};

export const BANKS: Bank[] = [
	{ value: 'cbe', name: 'Commercial Bank of Ethiopia (CBE)', kind: 'bank' },
	{ value: 'telebirr', name: 'Telebirr', kind: 'mobile_money' },
	{ value: 'awash', name: 'Awash Bank', kind: 'bank' },
	{ value: 'dashen', name: 'Dashen Bank', kind: 'bank' },
	{ value: 'abyssinia', name: 'Bank of Abyssinia', kind: 'bank' },
	{ value: 'cbe_birr', name: 'CBE Birr', kind: 'mobile_money' },
	{ value: 'wegagen', name: 'Wegagen Bank', kind: 'bank' },
	{ value: 'hibret', name: 'Hibret Bank', kind: 'bank' },
	{ value: 'nib', name: 'Nib International Bank', kind: 'bank' },
	{ value: 'coop', name: 'Cooperative Bank of Oromia', kind: 'bank' },
	{ value: 'oromia', name: 'Oromia Bank', kind: 'bank' },
	{ value: 'zemen', name: 'Zemen Bank', kind: 'bank' },
	{ value: 'lion', name: 'Lion International Bank', kind: 'bank' },
	{ value: 'bunna', name: 'Bunna Bank', kind: 'bank' },
	{ value: 'berhan', name: 'Berhan Bank', kind: 'bank' },
	{ value: 'abay', name: 'Abay Bank', kind: 'bank' },
	{ value: 'addis', name: 'Addis International Bank', kind: 'bank' },
	{ value: 'enat', name: 'Enat Bank', kind: 'bank' },
	{ value: 'global', name: 'Global Bank Ethiopia', kind: 'bank' },
	{ value: 'amhara', name: 'Amhara Bank', kind: 'bank' },
	{ value: 'ahadu', name: 'Ahadu Bank', kind: 'bank' },
	{ value: 'tsehay', name: 'Tsehay Bank', kind: 'bank' },
	{ value: 'tsedey', name: 'Tsedey Bank', kind: 'bank' },
	{ value: 'siinqee', name: 'Siinqee Bank', kind: 'bank' },
	{ value: 'gadaa', name: 'Gadaa Bank', kind: 'bank' },
	{ value: 'hijra', name: 'Hijra Bank', kind: 'bank' },
	{ value: 'zamzam', name: 'ZamZam Bank', kind: 'bank' },
	{ value: 'shabelle', name: 'Shabelle Bank', kind: 'bank' },
	{ value: 'rammis', name: 'Rammis Bank', kind: 'bank' },
	{ value: 'sidama', name: 'Sidama Bank', kind: 'bank' },
	{ value: 'omo', name: 'Omo Microfinance', kind: 'bank' },
	{ value: 'goh', name: 'Goh Betoch Bank', kind: 'bank' },
	{ value: 'dbe', name: 'Development Bank of Ethiopia', kind: 'bank' },
	{ value: 'mpesa', name: 'M-Pesa', kind: 'mobile_money' },
	{ value: 'hellocash', name: 'HelloCash', kind: 'mobile_money' },
	{ value: 'amole', name: 'Amole', kind: 'mobile_money' },
	{ value: 'kacha', name: 'Kacha', kind: 'mobile_money' },
	{ value: 'awash_birr', name: 'Awash Birr', kind: 'mobile_money' },
	{ value: 'other', name: 'Another bank', kind: 'bank' }
];

export const bankOf = (code: string | null | undefined) =>
	BANKS.find((b) => b.value === code) ?? null;

/** Logos kept in `static/banks`, by bank code (the Bank of Abyssinia's file is `boa`). */
const LOGO_FILES: Record<string, string> = {
	abay: 'abay',
	awash: 'awash',
	berhan: 'berhan',
	abyssinia: 'boa',
	bunna: 'bunna',
	cbe: 'cbe',
	coop: 'coop',
	dashen: 'dashen',
	enat: 'enat',
	hibret: 'hibret',
	mpesa: 'mpesa',
	nib: 'nib',
	oromia: 'oromia',
	telebirr: 'telebirr',
	tsehay: 'tsehay',
	wegagen: 'wegagen',
	zemen: 'zemen'
};

/** The picture for an account kept under a bank's usual name, or null when there is none. */
export function logoFor(name: string) {
	const bank = BANKS.find((b) => b.name.toLowerCase() === name.trim().toLowerCase());
	const file = bank ? LOGO_FILES[bank.value] : undefined;
	return file ? `/banks/${file}.png` : null;
}
