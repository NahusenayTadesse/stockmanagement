/**
 * The Quick store on the phone: the shop's figures, the sales made but not yet sent, and the
 * sending. A sale is made at once — kept in the phone's storage with a number of its own — and
 * sent when there is a line; sent twice, it lands once. Counts, prices and new items need the
 * server and are refused with no connection.
 */
import { idb, keepStorage, prefs } from './idb';
import type { QuickState } from '$lib/server/quick';
import type { QuickSaleInput } from '$lib/schemas/quick';
import type { Tier } from '$lib/quick';

/** What the screen shows of a sale still on the phone, plus what the server needs. */
export type PendingSale = {
	id: string;
	at: string;
	locationId: number;
	lines: {
		itemId: number;
		name: string;
		unit: string;
		quantity: number;
		unitPrice: number;
		tier: Tier;
	}[];
	pay: 'cash' | 'transfer';
	bank: string | null;
	/** Before tax, as the till worked it out: for the list on the phone. */
	total: number;
	hasReceipt: boolean;
	/** The server would not take it, and why. */
	error?: string;
};

type Offline = 'offline';
type SendResult = 'ok' | 'refused' | Offline;

export class QuickStore {
	state = $state<QuickState>() as QuickState;
	queue = $state<PendingSale[]>([]);
	online = $state(true);
	syncing = $state(false);
	/** The line is up but the session is not: signing in again lets the queue go. */
	signedOut = $state(false);
	notice = $state('');
	lastSync = $state<number | null>(null);
	/** An item just added, to be sold next: the Sell tab puts it in the sale when it opens. */
	sellItemId = $state<number | null>(null);
	/** Asked from another tab: open the add-an-item sheet when the Stock tab shows. */
	openNewItem = $state(false);

	#started = false;
	#running = false;

	constructor(initial: QuickState) {
		// Set at once, so the page can be drawn on the server and before storage answers.
		this.state = initial;
	}

	/** Pieces still to send. */
	get waiting() {
		return this.queue.filter((s) => !s.error);
	}
	get refused() {
		return this.queue.filter((s) => s.error);
	}

	/** Opens with what the page brought, unless the phone holds something newer (a kept page). */
	async start() {
		if (this.#started || !this.state) return;
		this.#started = true;
		this.online = navigator.onLine;
		const initial = this.state;
		const kept = await idb.get<QuickState>('kv', 'state');
		if (kept && kept.asOf > initial.asOf && kept.locationId === initial.locationId) {
			this.state = kept;
		} else {
			await idb.put('kv', 'state', initial);
		}
		this.queue = (await idb.all<PendingSale>('queue')).sort((a, b) => a.at.localeCompare(b.at));
		keepStorage();
		addEventListener('online', () => {
			this.online = true;
			void this.sync();
		});
		addEventListener('offline', () => (this.online = false));
		setInterval(() => {
			if (this.waiting.length) void this.sync();
		}, 30_000);
		void this.sync();
	}

	/** The latest figures from the server, kept on the phone; false with no line. */
	async refresh(place?: number): Promise<boolean> {
		if (!navigator.onLine) return false;
		try {
			const at = place ?? this.state?.locationId;
			const res = await fetch(`/dashboard/quick/api/state${at ? `?place=${at}` : ''}`, {
				headers: { accept: 'application/json' }
			});
			if (res.redirected || !res.headers.get('content-type')?.includes('json')) {
				this.signedOut = true;
				return false;
			}
			if (!res.ok) return false;
			this.signedOut = false;
			const fresh = (await res.json()) as QuickState;
			this.state = fresh;
			await idb.put('kv', 'state', fresh);
			this.lastSync = Date.now();
			return true;
		} catch {
			return false;
		}
	}

	/** Makes a sale now: kept on the phone, then sent when it can be. */
	async sell(
		sale: Omit<PendingSale, 'id' | 'at' | 'hasReceipt' | 'error'>,
		receipt: Blob | null,
		receiptName = 'transfer.jpg'
	) {
		const made: PendingSale = {
			...sale,
			id: crypto.randomUUID(),
			// A timestamp, not reactive state.
			// eslint-disable-next-line svelte/prefer-svelte-reactivity
			at: new Date().toISOString(),
			hasReceipt: Boolean(receipt)
		};
		if (receipt) await idb.put('receipts', made.id, { blob: receipt, name: receiptName });
		await idb.put('queue', made.id, $state.snapshot(made));
		this.queue = [...this.queue, made];
		if (sale.bank) prefs.set('bank', sale.bank);
		// Online, give it a moment to arrive, so the screen can say "sent"; a slow line is not waited for.
		if (navigator.onLine) {
			await Promise.race([this.sync(), new Promise((resolve) => setTimeout(resolve, 4000))]);
		}
		return made;
	}

	/** Drops a sale the server would not take, after the person has seen why. */
	async discard(id: string) {
		await idb.del('queue', id);
		await idb.del('receipts', id);
		this.queue = this.queue.filter((s) => s.id !== id);
	}

	async sync() {
		if (this.#running || !this.#started || !navigator.onLine) return;
		this.#running = true;
		this.syncing = true;
		let sent = false;
		try {
			for (const sale of this.waiting) {
				const result = await this.#send(sale);
				if (result === 'offline') break;
				if (result === 'ok') sent = true;
			}
			if (sent || !this.waiting.length) await this.refresh();
		} finally {
			this.syncing = false;
			this.#running = false;
		}
	}

	async #send(sale: PendingSale): Promise<SendResult> {
		const body: QuickSaleInput = {
			requestKey: sale.id,
			locationId: sale.locationId,
			lines: sale.lines.map(({ itemId, quantity, unitPrice, tier }) => ({
				itemId,
				quantity,
				unitPrice,
				tier
			})),
			pay: sale.pay,
			bank: sale.pay === 'transfer' ? sale.bank : null,
			soldAt: sale.at
		};
		const form = new FormData();
		form.set('payload', JSON.stringify(body));
		if (sale.hasReceipt) {
			const kept = await idb.get<{ blob: Blob; name: string }>('receipts', sale.id);
			if (kept) form.set('receipt_0', new File([kept.blob], kept.name, { type: kept.blob.type }));
		}
		try {
			const res = await fetch('/dashboard/quick/api/sale', {
				method: 'POST',
				headers: { accept: 'application/json' },
				body: form
			});
			if (res.redirected || !res.headers.get('content-type')?.includes('json')) {
				this.signedOut = true;
				return 'offline';
			}
			if (res.ok) {
				this.signedOut = false;
				await this.discard(sale.id);
				return 'ok';
			}
			if (res.status === 400) {
				const why = ((await res.json().catch(() => null)) as { error?: string } | null)?.error;
				const marked = { ...sale, error: why ?? 'The server could not take this sale' };
				await idb.put('queue', sale.id, marked);
				this.queue = this.queue.map((s) => (s.id === sale.id ? marked : s));
				return 'refused';
			}
			if (res.status === 401 || res.status === 403) this.signedOut = true;
			return 'offline';
		} catch {
			return 'offline';
		}
	}

	/** An edit that needs the server (counts, prices, new items): refused with no line. */
	async manage(body: Record<string, unknown>): Promise<{ error: string | null; id?: number }> {
		if (!navigator.onLine) return { error: 'needs_connection' };
		try {
			const res = await fetch('/dashboard/quick/api/manage', {
				method: 'POST',
				headers: { 'content-type': 'application/json', accept: 'application/json' },
				body: JSON.stringify(body)
			});
			if (res.redirected) return { error: 'signed_out' };
			const reply = (await res.json().catch(() => null)) as {
				ok?: boolean;
				error?: string;
				id?: number;
			} | null;
			if (!res.ok || !reply?.ok) return { error: reply?.error ?? 'failed' };
			await this.refresh();
			return { error: null, id: reply.id };
		} catch {
			return { error: 'needs_connection' };
		}
	}

	/** Takes back a sale made by mistake: needs the server, so refused with no line. */
	async removeSale(saleId: number, reason: string): Promise<{ error: string | null }> {
		if (!navigator.onLine) return { error: 'needs_connection' };
		try {
			const res = await fetch('/dashboard/quick/api/remove', {
				method: 'POST',
				headers: { 'content-type': 'application/json', accept: 'application/json' },
				body: JSON.stringify({ saleId, reason })
			});
			if (res.redirected) return { error: 'signed_out' };
			const reply = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
			if (!res.ok || !reply?.ok) return { error: reply?.error ?? 'failed' };
			await this.refresh();
			return { error: null };
		} catch {
			return { error: 'needs_connection' };
		}
	}

	remembered = {
		bank: () => prefs.get('bank'),
		place: () => Number(prefs.get('place')) || null,
		setPlace: (id: number) => prefs.set('place', String(id))
	};
}
