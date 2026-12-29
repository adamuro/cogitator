/**
 * Keeps the app working without a connection. Its pages and the unit data come from the network whenever it answers in
 * time, and otherwise from what was saved the last time. The files of the app, whose names change with their content,
 * are saved as soon as a saved page refers to them, together with the files that they refer to in turn, and deleted
 * once no saved page needs them any more. Only built apps register this, see src/components/offline-support.tsx.
 */

const worker = /** @type {ServiceWorkerGlobalScope} */ (
	/** @type {unknown} */ (self)
);

/** The pages and the unit data, which are saved again whenever they change. */
const PAGES = "cogitator-pages";
/** The files that the pages need, whose names change with their content. */
const FILES = "cogitator-files";

/**
 * The pages of the app, but for the many ones of the best units, which need a connection. Links to fights and to lists
 * show the first page without one, which can open them itself.
 */
const PAGE_PATHS = ["/", "/how-it-works", "/changelog", "/privacy", "/terms"];
/** What's saved as soon as the app is installed, the first page first. */
const SAVED_PATHS = [
	...PAGE_PATHS,
	"/units.json",
	"/details.json",
	"/manifest.webmanifest",
];
/** Where the files that the saved pages need are listed, together with what the pages themselves refer to. */
const FILE_LIST = "/offline-files.json";

/** How long the network has to answer, in milliseconds, before what was saved is shown instead. */
const PATIENCE = 3000;
/**
 * Whether the app runs on the computer that it's made on, where the same address can be a built app one day and the
 * development server the next. That server is waited for however long it takes to make its first page, which then
 * removes this service worker.
 */
const IS_LOCAL = ["localhost", "127.0.0.1", "[::1]"].includes(
	location.hostname,
);

/** Saved answers are found by their addresses, whatever the requests asked for. */
const MATCH = { ignoreVary: true };

/** The files of the app, as pages and scripts name them: "/_next/static/chunks/…" or just "static/chunks/…". */
const FILE_NAMES = /(?:\/_next\/)?static\/(?:chunks|media)\/[\w.~-]+/g;
/** Fonts and pictures in a stylesheet, as seen from where the stylesheet is. */
const STYLE_URLS = /url\((["']?)([^"')]+)\1\)/g;
/** Pictures that the server makes smaller, by their original files. */
const PICTURES = /\/_next\/image\?url=([^&"'\s\\]+)/g;
/** The icons of a page, whose versions are in their addresses. */
const ICONS = /(?:href|src)="(\/[\w.-]+\.(?:ico|png|svg)\?[^"]+)"/g;

worker.addEventListener("install", (event) => {
	// The new version takes over at once. Pages that are open only ask it for files that their own version names.
	event.waitUntil(saveAll().then(() => worker.skipWaiting()));
});

worker.addEventListener("activate", (event) => {
	event.waitUntil(
		(async () => {
			for (const name of await caches.keys()) {
				const isOld =
					name.startsWith("cogitator-") && name !== PAGES && name !== FILES;
				if (isOld) await caches.delete(name);
			}
			// The page that installed it is looked after too, from now on.
			await worker.clients.claim();
		})(),
	);
});

worker.addEventListener("fetch", (event) => {
	const { request } = event;
	const url = new URL(request.url);
	// Everything else, such as signing in and the saved fights of an account, needs the network.
	if (request.method !== "GET" || url.origin !== location.origin) return;

	if (request.mode === "navigate") {
		if (isPage(url)) event.respondWith(openPage(event, url));
	} else if (isFile(url)) {
		event.respondWith(openFile(event, url));
	} else if (SAVED_PATHS.includes(url.pathname) && !url.search) {
		event.respondWith(
			preferNetwork(event, fetch(request), url.pathname, url.pathname),
		);
	}
});

/**
 * Whether an address is one of the app's pages, or a link to a fight or to a list. The pictures of links are for other
 * apps, which have a connection.
 * @param {URL} url
 */
function isPage(url) {
	return (
		PAGE_PATHS.includes(url.pathname) ||
		/^\/(?:fight|list)\/[^/]+$/.test(url.pathname)
	);
}

/**
 * Whether an address is one of the app's files, which never change: the built files, pictures in other sizes, and icons
 * with their versions in their addresses.
 * @param {URL} url
 */
function isFile(url) {
	const { pathname, search } = url;
	return (
		pathname.startsWith("/_next/static/") ||
		pathname === "/_next/image" ||
		(search !== "" && /^\/[\w.-]+\.(?:ico|png|svg)$/.test(pathname))
	);
}

/**
 * Where a file is saved. Built files are the same whatever their addresses ask for, such as the scripts of the worker
 * that plays out fights, whose addresses have its settings.
 * @param {URL} url
 */
function getFileKey(url) {
	return url.pathname.startsWith("/_next/static/")
		? url.origin + url.pathname
		: url.href;
}

/**
 * The original of a picture that the server makes smaller, which is one of the built files. Null for anything else.
 * @param {URL} url
 */
function getPictureSource(url) {
	if (url.pathname !== "/_next/image") return null;
	const source = url.searchParams.get("url");
	return source?.startsWith("/_next/static/") ? url.origin + source : null;
}

/**
 * Shows a page from the network, or the saved one if the network doesn't answer in time. The page of a link isn't saved,
 * so without a connection it shows the first page, which finds the fight or the list in the address.
 * @param {FetchEvent} event
 * @param {URL} url
 */
async function openPage(event, url) {
	const path = PAGE_PATHS.includes(url.pathname) ? url.pathname : null;
	// After a fresh page, the other pages and the unit data are saved again if they've changed, and so are the files.
	return preferNetwork(
		event,
		fetch(event.request),
		path,
		path ?? "/",
		async () => {
			const others = SAVED_PATHS.filter((saved) => saved !== path);
			await Promise.allSettled(others.map(save));
			await updateFiles();
		},
	);
}

/**
 * Answers with what the network sends if that comes in time, and with what was saved otherwise. What the network sends
 * later is still saved.
 * @param {FetchEvent} event
 * @param {Promise<Response>} network
 * @param {string | null} path Where the answer is saved, or null if it isn't.
 * @param {string} fallback What's shown without the network.
 * @param {() => Promise<void>} [afterwards] What's done once a fresh answer is saved.
 * @returns {Promise<Response>}
 */
async function preferNetwork(event, network, path, fallback, afterwards) {
	const fresh = network.then((response) => ({
		response,
		copy: response.ok && path !== null ? response.clone() : null,
	}));
	// Browsers only let the service worker go on once it has answered if it says so before then.
	event.waitUntil(
		fresh
			.then(async ({ response, copy }) => {
				if (!response.ok) return;
				if (path !== null && copy) await keep(path, copy);
				await afterwards?.();
			})
			.catch(() => {}),
	);
	const answer = fresh.then(({ response }) => response);
	/** @type {Promise<null>} */
	const late = IS_LOCAL
		? new Promise(() => {})
		: new Promise((resolve) => setTimeout(resolve, PATIENCE, null));
	const first = await Promise.race([answer.catch(() => null), late]);
	if (first) return first;

	const saved = await (await caches.open(PAGES)).match(fallback, MATCH);
	// Without anything saved, it waits for the network, or fails like it.
	return saved ?? answer;
}

/**
 * Saves the answer for a page or the unit data, unless it's the same as the saved one.
 * @param {string} path
 * @param {Response} response
 * @returns {Promise<void>}
 */
async function keep(path, response) {
	const cache = await caches.open(PAGES);
	const tag = response.headers.get("etag");
	const saved = await cache.match(path, MATCH);
	if (tag && saved?.headers.get("etag") === tag) {
		await response.body?.cancel();
		return;
	}
	await cache.put(path, response);
}

/**
 * Asks the network for a page or the unit data again, and saves it if it has changed. The browser checks with the
 * server whether its own copy is still the latest one.
 * @param {string} path
 */
async function save(path) {
	const response = await fetch(path, { cache: "no-cache" });
	if (!response.ok) throw new Error(`${path} couldn't be loaded.`);
	await keep(path, response);
}

/** Saves the pages, the unit data and every file that the pages need. The first page is needed for anything to work. */
async function saveAll() {
	const [first = "/", ...others] = SAVED_PATHS;
	await save(first);
	await Promise.allSettled(others.map(save));
	await updateFiles();
}

/**
 * Shows a file from what was saved. A file that isn't saved yet is saved once the network sends it. Without a
 * connection, a picture in a size that wasn't saved is shown in its original size.
 * @param {FetchEvent} event
 * @param {URL} url
 * @returns {Promise<Response>}
 */
async function openFile(event, url) {
	const cache = await caches.open(FILES);
	const key = getFileKey(url);
	const saved = await cache.match(key, MATCH);
	if (saved) return answerFor(saved, url);

	try {
		const response = await fetch(event.request);
		if (response.ok) event.waitUntil(cache.put(key, response.clone()));
		return response;
	} catch (error) {
		const source = getPictureSource(url);
		const original = source && (await cache.match(source, MATCH));
		if (original) return original;
		throw error;
	}
}

/**
 * A saved file as the answer for an address that asked for it. The worker that plays out fights reads its settings in
 * the address of its script, which it only gets if the answer doesn't have an address of its own, where it was saved.
 * @param {Response} saved
 * @param {URL} url
 * @returns {Response}
 */
function answerFor(saved, url) {
	if (saved.url === url.href) return saved;
	const { status, statusText, headers } = saved;
	return new Response(saved.body, { status, statusText, headers });
}

/** The update of the saved files that's going on, which another one waits for. */
/** @type {Promise<void> | null} */
let updating = null;

/** Saves the files that the saved pages need, and deletes the others. One update runs at a time. */
function updateFiles() {
	const next = (updating ?? Promise.resolve()).then(saveFiles, saveFiles);
	updating = next;
	return next;
}

/**
 * Saves every file that the saved pages refer to, and the files that those refer to in turn. Once all of them are saved,
 * the files that none of them need are deleted, unless a file couldn't be loaded. Nothing is loaded if the pages refer
 * to the same files as last time, and those are all still there.
 */
async function saveFiles() {
	const pages = await caches.open(PAGES);
	const files = await caches.open(FILES);
	/** @type {Set<string>} */
	const named = new Set();
	for (const path of PAGE_PATHS) {
		const page = await pages.match(path, MATCH);
		const base = new URL(path, location.origin);
		if (!page) continue;
		for (const link of findLinks(await page.text(), base)) named.add(link);
	}
	const roots = [...named].sort();

	const known = await readFileList(pages);
	if (known && known.roots.join() === roots.join()) {
		const found = await Promise.all(
			known.files.map((file) => files.match(file, MATCH)),
		);
		if (found.every(Boolean)) return;
	}

	const needed = await gatherFiles(files, roots);
	if (!needed) return;
	await pages.put(
		FILE_LIST,
		new Response(JSON.stringify({ roots, files: [...needed] }), {
			headers: { "Content-Type": "application/json" },
		}),
	);
	for (const request of await files.keys()) {
		const url = new URL(request.url);
		if (!needed.has(getPictureSource(url) ?? getFileKey(url))) {
			await files.delete(request);
		}
	}
}

/**
 * The files that were saved for the pages last time, and what the pages themselves referred to then.
 * @param {Cache} pages
 * @returns {Promise<{ roots: string[], files: string[] } | null>}
 */
async function readFileList(pages) {
	try {
		const list = await (await pages.match(FILE_LIST, MATCH))?.json();
		const isList =
			Array.isArray(list?.roots) &&
			Array.isArray(list?.files) &&
			[...list.roots, ...list.files].every((item) => typeof item === "string");
		return isList ? list : null;
	} catch {
		return null;
	}
}

/**
 * Saves files that aren't saved yet, starting with these and going on with the files that their scripts and stylesheets
 * refer to. Returns the files that are needed, or null if one of them couldn't be loaded. A name that only looked like
 * the name of a file, which the server doesn't know, is left out.
 * @param {Cache} files
 * @param {string[]} roots
 * @returns {Promise<Set<string> | null>}
 */
async function gatherFiles(files, roots) {
	/** @type {Set<string>} */
	const needed = new Set();
	const waiting = [...roots];
	for (let link = waiting.pop(); link !== undefined; link = waiting.pop()) {
		if (needed.has(link)) continue;
		needed.add(link);

		let response = await files.match(link, MATCH);
		if (!response) {
			try {
				response = await fetch(link);
			} catch {
				return null;
			}
			if (!response.ok) continue;
			await files.put(link, response.clone());
		}
		const url = new URL(link);
		if (/\.(?:js|css)$/.test(url.pathname)) {
			for (const found of findLinks(await response.text(), url)) {
				if (!needed.has(found)) waiting.push(found);
			}
		}
	}
	return needed;
}

/**
 * The files that a page, a script or a stylesheet refers to, where they're saved. Pictures that the server makes
 * smaller are their original files.
 * @param {string} text
 * @param {URL} base Where the text is from.
 * @returns {Set<string>}
 */
function findLinks(text, base) {
	/** @type {Set<string>} */
	const links = new Set();
	/** @param {string} link */
	const add = (link) => {
		const url = new URL(link, base);
		if (url.origin === base.origin && isFile(url)) links.add(getFileKey(url));
	};
	for (const [name] of text.matchAll(FILE_NAMES)) {
		add(`/_next/${name.replace(/^\/_next\//, "")}`);
	}
	if (base.pathname.endsWith(".css")) {
		for (const [, , link = ""] of text.matchAll(STYLE_URLS)) {
			if (!link.startsWith("data:")) add(link);
		}
	}
	for (const [, source = ""] of text.matchAll(PICTURES)) {
		try {
			add(decodeURIComponent(source));
		} catch {
			// Not the address of a picture after all.
		}
	}
	for (const [, icon = ""] of text.matchAll(ICONS)) {
		add(icon.replaceAll("&amp;", "&"));
	}
	return links;
}
