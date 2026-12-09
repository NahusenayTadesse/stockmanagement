import type { Session, User } from '$lib/server/auth';
import type { SubscriptionSummary } from '$lib/server/billing/subscriptions';

declare global {
	namespace App {
		interface Error {
			requestId?: string;
		}
		interface Locals {
			requestId: string;
			user?: User | null;
			session?: Session | null;
			/** The viewer's business, from their user row. See `$lib/server/tenant`. */
			orgId: number | null;
			permList: string[];
			isSuperAdmin: boolean;
			/**
			 * The features the viewer's business has on (`$lib/features`), set by the kit's hook for a
			 * signed-in viewer. Read with `hasFeature(locals, …)`.
			 */
			features?: string[];
			/** Digital Construct's own staff: may open `/admin`. */
			siteAdmin: boolean;
			/**
			 * The viewer's business's subscription today, set for requests under `/dashboard`. The
			 * gate in `hooks.server.ts` has already turned a blocked business away by then.
			 */
			subscription: SubscriptionSummary | null;
		}
		interface PageData {
			flash?: { type: 'success' | 'error'; message: string };
		}
	}
}

export {};
