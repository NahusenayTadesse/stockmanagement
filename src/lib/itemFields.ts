import type { FeatureId } from '$lib/features';

/**
 * The item fields that belong to a feature: hidden on the item form and the item page while the
 * feature is off, and kept as they were by the server (`keepHiddenFields`). One list, so a field
 * and its feature are named in one place.
 */
export const FEATURE_FIELDS: Partial<Record<FeatureId, string[]>> = {
	lots: ['trackLots', 'trackExpiry'],
	serials: ['trackSerials'],
	variants: ['parentItemId', 'variantLabel'],
	kits: ['isKit'],
	reorder: ['reorderLevel'],
	services: ['stockTracked'],
	warranty: ['warrantyMonths'],
	itemTax: ['taxCode', 'totRate'],
	rentals: ['leasable'],
	medicines: ['prescriptionOnly', 'controlledSubstance'],
	storage: ['storageCondition', 'perishable'],
	weights: ['weightKg'],
	supplies: ['sellable', 'purchasable', 'consumable'],
	secondName: ['nameAm']
};

/** The feature an item field belongs to, if any. */
const FIELD_FEATURE = new Map(
	Object.entries(FEATURE_FIELDS).flatMap(([feature, fields]) =>
		(fields ?? []).map((field) => [field, feature as FeatureId])
	)
);

/** Whether an item field is shown, given the features the business has on (`kit.has`). */
export function itemFieldOn(field: string, has: (feature: string) => boolean) {
	const feature = FIELD_FEATURE.get(field);
	return !feature || has(feature);
}
