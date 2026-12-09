import ShoppingBag from '@lucide/svelte/icons/shopping-bag';
import Contact from '@lucide/svelte/icons/contact';
import Clock from '@lucide/svelte/icons/clock';
import Tags from '@lucide/svelte/icons/tags';
import FileText from '@lucide/svelte/icons/file-text';
import Calculator from '@lucide/svelte/icons/calculator';
import Timer from '@lucide/svelte/icons/timer';
import Barcode from '@lucide/svelte/icons/barcode';
import CalendarClock from '@lucide/svelte/icons/calendar-clock';
import ScanSearch from '@lucide/svelte/icons/scan-search';
import Layers from '@lucide/svelte/icons/layers';
import ClipboardCheck from '@lucide/svelte/icons/clipboard-check';
import Building2 from '@lucide/svelte/icons/building-2';
import ClipboardList from '@lucide/svelte/icons/clipboard-list';
import ShoppingCart from '@lucide/svelte/icons/shopping-cart';
import Banknote from '@lucide/svelte/icons/banknote';
import Receipt from '@lucide/svelte/icons/receipt';
import ShieldCheck from '@lucide/svelte/icons/shield-check';
import MessageSquare from '@lucide/svelte/icons/message-square';
import type { Component } from 'svelte';
import type { IconProps } from '@lucide/svelte';
import type { Feature } from '@nahu/admin-kit/features';
import { FEATURES, type FeatureId } from '$lib/features';

const ICONS: Record<FeatureId, Component<IconProps>> = {
	sales: ShoppingBag,
	customers: Contact,
	credit: Clock,
	priceLists: Tags,
	quotes: FileText,
	pos: Calculator,
	shifts: Timer,
	barcodes: Barcode,
	lots: CalendarClock,
	serials: ScanSearch,
	variants: Layers,
	counts: ClipboardCheck,
	branches: Building2,
	requisitions: ClipboardList,
	purchasing: ShoppingCart,
	money: Banknote,
	fiscal: Receipt,
	approvals: ShieldCheck,
	sms: MessageSquare
};

/**
 * The features with their icons, for the settings screen and the questionnaire. Kept apart from
 * `$lib/features`, which plain Node (the seed) imports and which cannot load a `.svelte` icon.
 * Getters, not a spread: a spread would freeze the words in the language of the moment.
 */
export const FEATURES_WITH_ICONS: Feature[] = FEATURES.map((feature) => ({
	id: feature.id,
	requires: feature.requires,
	icon: ICONS[feature.id as FeatureId],
	get group() {
		return feature.group;
	},
	get title() {
		return feature.title;
	},
	get description() {
		return feature.description;
	}
}));
