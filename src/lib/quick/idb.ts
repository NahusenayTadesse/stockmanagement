/**
 * The Quick store's own storage on the phone: what the shop held when last heard from (`kv`), the
 * sales not yet sent (`queue`) and the transfer screenshots that go with them (`receipts`, as
 * image blobs).
 *
 * IndexedDB rather than localStorage: localStorage holds only text and about 5 MB, and a
 * screenshot is neither. Where IndexedDB is not there (a private window), it keeps to memory, so
 * the till still works until the page closes.
 */
export type StoreName = 'kv' | 'queue' | 'receipts';
const STORES: StoreName[] = ['kv', 'queue', 'receipts'];

const memory: Record<StoreName, Map<string, unknown>> = {
	kv: new Map(),
	queue: new Map(),
	receipts: new Map()
};

let opening: Promise<IDBDatabase | null> | undefined;

const open = () =>
	(opening ??= new Promise<IDBDatabase | null>((resolve) => {
		if (typeof indexedDB === 'undefined') return resolve(null);
		try {
			const request = indexedDB.open('stock-quick-store', 1);
			request.onupgradeneeded = () => {
				for (const name of STORES) request.result.createObjectStore(name);
			};
			request.onsuccess = () => resolve(request.result);
			request.onerror = () => resolve(null);
			request.onblocked = () => resolve(null);
		} catch {
			resolve(null);
		}
	}));

const done = <T>(request: IDBRequest<T>) =>
	new Promise<T>((resolve, reject) => {
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
	});

/** Runs one request on a store; null when IndexedDB is not there. */
async function run<T>(
	name: StoreName,
	mode: IDBTransactionMode,
	make: (store: IDBObjectStore) => IDBRequest<T>
): Promise<{ value: T } | null> {
	const db = await open();
	if (!db) return null;
	try {
		return { value: await done(make(db.transaction(name, mode).objectStore(name))) };
	} catch {
		return null;
	}
}

export const idb = {
	async get<T>(name: StoreName, key: string): Promise<T | undefined> {
		const r = await run(name, 'readonly', (s) => s.get(key));
		return (r ? r.value : memory[name].get(key)) as T | undefined;
	},
	async put(name: StoreName, key: string, value: unknown) {
		memory[name].set(key, value);
		await run(name, 'readwrite', (s) => s.put(value, key));
	},
	async del(name: StoreName, key: string) {
		memory[name].delete(key);
		await run(name, 'readwrite', (s) => s.delete(key));
	},
	async all<T>(name: StoreName): Promise<T[]> {
		const r = await run(name, 'readonly', (s) => s.getAll());
		return (r ? r.value : [...memory[name].values()]) as T[];
	}
};

/** Asks the browser not to clear this storage when the phone runs short of space. */
export const keepStorage = () => navigator.storage?.persist?.().catch(() => false);

/** localStorage for the little things (the last bank, the last place), safe where it is blocked. */
export const prefs = {
	get: (key: string) => {
		try {
			return localStorage.getItem(`quick:${key}`);
		} catch {
			return null;
		}
	},
	set: (key: string, value: string) => {
		try {
			localStorage.setItem(`quick:${key}`, value);
		} catch {
			/* not kept: the till still works */
		}
	}
};
