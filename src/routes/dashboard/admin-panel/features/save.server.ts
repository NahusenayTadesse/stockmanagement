import type { RequestEvent } from '@sveltejs/kit';
import { enabledFeatures, featureChanges, featureChoices } from '@nahu/admin-kit/features';
import { readFeatureForm } from '@nahu/admin-kit/server/features';
import { requirePermission } from '@nahu/admin-kit/server/permissions';
import { FEATURES, PRESET_ITEM_DEFAULTS, QUESTIONS } from '$lib/features';
import { applyFeatureOptions, itemDefaultsAfter } from '$lib/server/featureImpact';
import { orgIdOf } from '$lib/server/tenant';
import { currentOrganization, updateOrganization } from '../organization.server';

/**
 * Saves what the business uses, from Settings → Features or the setup questions: the features
 * (with what they need), the answers when there are some, and the follow-ups the owner ticked
 * for the features turned off. Audited like every other change to the business.
 */
export async function saveFeatures(event: RequestEvent, data: FormData) {
	requirePermission(event.locals, 'features.manage');
	const orgId = orgIdOf(event.locals);
	const posted = readFeatureForm(data, FEATURES, QUESTIONS);
	const before = await currentOrganization(orgId);
	const was = enabledFeatures(FEATURES, before.features);

	// "Skip" keeps the features as they are and only marks the questions as seen.
	const enabled = data.has('skipped')
		? was
		: enabledFeatures(FEATURES, featureChoices(FEATURES, posted.enabled));
	const { added, removed } = featureChanges(FEATURES, was, enabled);
	const answered = data.has('answers') && !data.has('skipped');
	// The kind of business answered first brings its own new-item defaults: serial numbers ticked
	// for a phone shop, expiry dates for a pharmacy.
	const kind = answered ? posted.answers.kind : undefined;
	const preset =
		typeof kind === 'string'
			? PRESET_ITEM_DEFAULTS[kind as keyof typeof PRESET_ITEM_DEFAULTS]
			: undefined;

	await updateOrganization(
		event,
		before,
		{
			features: featureChoices(FEATURES, enabled),
			featuresChosenAt: new Date(),
			itemDefaults: itemDefaultsAfter(before.itemDefaults, added, posted.options, preset),
			...(answered ? { setupAnswers: posted.answers } : {})
		},
		{ also: (tx) => applyFeatureOptions(tx, orgId, removed, posted.options) }
	);
	return enabled;
}
