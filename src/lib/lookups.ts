import type { LookupField } from '@nahu/admin-kit/components/lookup/types';
import { m } from '$lib/paraglide/messages.js';

/**
 * The fields of the settings lists that other forms can add to in place — a category from the item
 * form, say. One list each, shared by the list's own screen and the quick-create dialog, so the two
 * ask for the same things. Functions, so the labels are read in the viewer's language.
 */
export const categoryFields = (
	/** The business keeps batches and expiry dates: the shelf-life fields are asked for. */
	expiry = true
): LookupField[] => [
	{ name: 'name', label: m.common_name(), type: 'text' },
	{ name: 'nameAm', label: m.admin_cat_name_am(), type: 'text', required: false },
	...(expiry ? expiryFields() : []),
	{ name: 'status', label: m.common_status(), type: 'boolean' }
];

/** A category's shelf-life rules: for a business with batches and expiry dates. */
export const CATEGORY_EXPIRY_FIELDS = [
	'expiryWarningDays',
	'minShelfLifeDays',
	'refuseShortShelfLife'
];

const expiryFields = (): LookupField[] => [
	{
		name: 'expiryWarningDays',
		label: m.admin_cat_warning_days(),
		type: 'number',
		placeholder: m.admin_cat_warning_placeholder()
	},
	{
		name: 'minShelfLifeDays',
		label: m.admin_cat_min_shelf(),
		type: 'number',
		required: false,
		placeholder: m.admin_cat_min_shelf_placeholder()
	},
	{
		name: 'refuseShortShelfLife',
		label: m.admin_cat_shorter(),
		type: 'boolean',
		trueLabel: m.admin_cat_refuse(),
		falseLabel: m.admin_cat_flag()
	}
];

export const unitFields = (): LookupField[] => [
	{ name: 'name', label: m.common_name(), type: 'text' },
	{
		name: 'symbol',
		label: m.admin_units_symbol(),
		type: 'text',
		placeholder: m.admin_units_symbol_placeholder()
	},
	{ name: 'status', label: m.common_status(), type: 'boolean' }
];

/** What expenses are filed under: a name, and the Amharic one shown to Amharic readers. */
export const expenseCategoryFields = (): LookupField[] => [
	{ name: 'name', label: m.common_name(), type: 'text' },
	{ name: 'nameAm', label: m.admin_cat_name_am(), type: 'text', required: false },
	{ name: 'status', label: m.common_status(), type: 'boolean' }
];

/** In a quick-create dialog, only what is needed now: the rest keeps its default. */
export const quickFields = (fields: LookupField[], keep: string[]) =>
	fields.filter((field) => keep.includes(field.name));
