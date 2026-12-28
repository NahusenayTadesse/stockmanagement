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
import HandCoins from '@lucide/svelte/icons/hand-coins';
import Receipt from '@lucide/svelte/icons/receipt';
import ShieldCheck from '@lucide/svelte/icons/shield-check';
import MessageSquare from '@lucide/svelte/icons/message-square';
import Package from '@lucide/svelte/icons/package';
import TrendingDown from '@lucide/svelte/icons/trending-down';
import Wrench from '@lucide/svelte/icons/wrench';
import Boxes from '@lucide/svelte/icons/boxes';
import BadgeCheck from '@lucide/svelte/icons/badge-check';
import Percent from '@lucide/svelte/icons/percent';
import KeyRound from '@lucide/svelte/icons/key-round';
import Pill from '@lucide/svelte/icons/pill';
import ThermometerSnowflake from '@lucide/svelte/icons/thermometer-snowflake';
import Weight from '@lucide/svelte/icons/weight';
import SprayCan from '@lucide/svelte/icons/spray-can';
import Languages from '@lucide/svelte/icons/languages';
import UserStar from '@lucide/svelte/icons/user-star';
import Smartphone from '@lucide/svelte/icons/smartphone';
import Store from '@lucide/svelte/icons/store';
import type { Component } from 'svelte';
import type { IconProps } from '@lucide/svelte';
import type { Feature } from '@nahu/admin-kit/features';
import { FEATURES, type FeatureId } from '$lib/features';

const ICONS: Record<FeatureId, Component<IconProps>> = {
	sales: ShoppingBag,
	commissions: UserStar,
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
	kits: Package,
	reorder: TrendingDown,
	counts: ClipboardCheck,
	branches: Building2,
	requisitions: ClipboardList,
	purchasing: ShoppingCart,
	money: Banknote,
	expenses: HandCoins,
	fiscal: Receipt,
	approvals: ShieldCheck,
	sms: MessageSquare,
	services: Wrench,
	packs: Boxes,
	warranty: BadgeCheck,
	itemTax: Percent,
	rentals: KeyRound,
	medicines: Pill,
	storage: ThermometerSnowflake,
	weights: Weight,
	supplies: SprayCan,
	secondName: Languages,
	quick: Smartphone,
	wholesale: Store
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
	get hides() {
		return feature.hides;
	},

	get title() {
		return feature.title;
	},
	get description() {
		return feature.description;
	}
}));
