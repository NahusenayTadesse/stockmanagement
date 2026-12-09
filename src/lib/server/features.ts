import { eq } from 'drizzle-orm';
import { enabledFeatures } from '@nahu/admin-kit/features';
import { db } from '$lib/server/db';
import { organization } from '$lib/server/db/schema';
import { FEATURES, type FeatureId } from '$lib/features';

type Reader = Pick<typeof db, 'select'>;

export { hasFeature, requireFeature } from '@nahu/admin-kit/server/features';

/**
 * The features a business has on, from what it chose (Settings → Features) and the catalog's
 * defaults. Read once per request by the hook (`locals.features`); code that runs outside a
 * request — posting, the cron, the seed — reads it here.
 */
export async function orgFeatures(orgId: number, reader: Reader = db): Promise<string[]> {
	const [row] = await reader
		.select({ features: organization.features })
		.from(organization)
		.where(eq(organization.id, orgId));
	return enabledFeatures(FEATURES, row?.features);
}

/** Whether a business has `feature` on — for code with an `orgId` and no request. */
export async function orgHas(orgId: number, feature: FeatureId, reader: Reader = db) {
	return (await orgFeatures(orgId, reader)).includes(feature);
}
