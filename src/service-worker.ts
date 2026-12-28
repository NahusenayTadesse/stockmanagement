/// <reference types="@sveltejs/kit" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />

/**
 * Lets the Quick store (`/dashboard/quick`) open with no connection. It keeps the built scripts
 * and styles (named by their content, so never stale) and the Quick store's own page, fetched
 * from the server first so it is current whenever there is a line. Every other page and all data
 * come from the server untouched: figures are never shown from a cache, and the kept page is
 * dropped on signing out or when the server stops letting the person in.
 *
 * Registered by the Quick store page only; the rest of the site never gets it.
 */
import { build, version } from '$service-worker';

const sw = self as unknown as ServiceWorkerGlobalScope;

const BUILT = `stock-built-${version}`;
const PAGE = 'stock-quick-page';
/** Item photos seen on the Quick store, so the picture grid still shows with no connection. */
const PHOTOS = 'stock-quick-photos';
const PAGE_PATH = '/dashboard/quick';
const BUILT_FILES = new Set(build);

sw.addEventListener('install', (event) => {
	event.waitUntil(caches.open(BUILT).then((cache) => cache.addAll(build)));
});

sw.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			for (const key of await caches.keys()) {
				if (key !== BUILT && key !== PAGE && key !== PHOTOS) await caches.delete(key);
			}
			await sw.clients.claim();
		})()
	);
});

/** The page's "new version" button, if it ever has one. */
sw.addEventListener('message', (event) => {
	if (event.data === 'skip-waiting') void sw.skipWaiting();
});

/** The Quick store from the server, kept as it is each time; the kept one with no line. */
async function quickPage(request: Request) {
	const cache = await caches.open(PAGE);
	try {
		const response = await fetch(request);
		// Sent away (to sign in) or refused: nothing of it stays.
		if (response.ok && !response.redirected) await cache.put(PAGE_PATH, response.clone());
		else await cache.delete(PAGE_PATH);
		return response;
	} catch {
		return (await cache.match(PAGE_PATH)) ?? Response.error();
	}
}

sw.addEventListener('fetch', (event) => {
	const request = event.request;
	const url = new URL(request.url);
	if (url.origin !== sw.location.origin) return;

	// Signing out takes the kept page with it; the request itself goes through untouched.
	if (
		request.method === 'POST' &&
		url.pathname === '/dashboard' &&
		url.searchParams.has('/logout')
	) {
		event.waitUntil(Promise.all([caches.delete(PAGE), caches.delete(PHOTOS)]));
		return;
	}
	if (request.method !== 'GET') return;

	if (request.mode === 'navigate') {
		if (url.pathname === PAGE_PATH) return void event.respondWith(quickPage(request));
		// The app opens at the dashboard: with no line, a phone that has the Quick store goes to it.
		if (url.pathname === '/dashboard') {
			event.respondWith(
				(async () => {
					try {
						return await fetch(request);
					} catch {
						if (await (await caches.open(PAGE)).match(PAGE_PATH)) {
							return Response.redirect(new URL(PAGE_PATH, url.origin).href, 302);
						}
						return Response.error();
					}
				})()
			);
		}
		return;
	}

	// An item photo (the Quick store asks for them with `?p`): a picture's name never changes, so one
	// seen is kept and shown when the network does not answer. Bank receipts and every other file
	// under the same route are never kept on the phone.
	if (url.pathname.startsWith('/dashboard/files/') && url.searchParams.has('p')) {
		event.respondWith(
			(async () => {
				const cache = await caches.open(PHOTOS);
				const hit = await cache.match(request);
				if (hit) return hit;
				const response = await fetch(request);
				if (response.ok) void cache.put(request, response.clone());
				return response;
			})()
		);
		return;
	}

	// A built file: from the cache, since its name changes with its content.
	if (BUILT_FILES.has(url.pathname)) {
		event.respondWith(
			(async () => {
				const hit = await caches.match(request, { cacheName: BUILT });
				if (hit) return hit;
				const response = await fetch(request);
				if (response.ok) void caches.open(BUILT).then((c) => c.put(request, response.clone()));
				return response;
			})()
		);
	}
});
