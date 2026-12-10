import { describe, expect, it } from 'vitest';
import { fillPlaceholders } from './warranty';
import { coveredProducts } from './server/warranty';

const values = {
	customer: 'Abebe <b>Kebede</b>',
	business: 'Yoni Mobile',
	invoice: 'SAL-1',
	date: '1 Tahsas 2019',
	branch: 'Bole'
};

describe('warranty certificate', () => {
	it('fills the placeholders, escaping what it fills in and keeping unknown braces', () => {
		expect(fillPlaceholders('<p>{business} to {customer}, {invoice} {nope}</p>', values)).toBe(
			'<p>Yoni Mobile to Abebe &lt;b&gt;Kebede&lt;/b&gt;, SAL-1 {nope}</p>'
		);
	});

	it('lists only lines with a warranty, covered from the day of the sale', () => {
		const line = { unit: 'pc', sku: null, serials: null, warrantyMonths: null };
		const covered = coveredProducts(
			[
				{ ...line, id: 1, item: 'Phone', quantity: -2, serials: 'A1\nB2\n', warrantyMonths: 12 },
				{ ...line, id: 2, item: 'Case', quantity: -1 },
				{ ...line, id: 3, item: 'Charger', quantity: -1, warrantyMonths: 1 }
			],
			'2026-01-31'
		);
		expect(covered.map((p) => [p.name, p.quantity, p.serials, p.until])).toEqual([
			['Phone', 2, ['A1', 'B2'], '2027-01-31'],
			['Charger', 1, [], '2026-02-28']
		]);
	});
});
