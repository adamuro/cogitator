import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, test } from "@jest/globals";
import sitemap from "@/app/sitemap";
import { TARGETS_PATH } from "@/targets/page";

const ORIGIN = "https://cogitator.test";
/** Where developers run the app. */
const LOCAL = "http://localhost:3000";
const SOURCE = readFileSync(join(__dirname, "../../../public/sw.js"), "utf8");

/** What the service worker answers with, by address. */
type Files = Record<string, string>;

interface Options {
	/** What the network sends, by path. Without it, there's no connection. */
	network?: Files;
	/**
	 * How long the network takes: "late" answers once the service worker has stopped waiting, as soon as the test
	 * releases it, and "never" doesn't answer at all.
	 */
	delay?: "none" | "late" | "never";
	/** Where the app runs. */
	origin?: string;
}

/** A browser cache, which finds answers by their addresses. */
class FakeCache {
	readonly answers = new Map<string, Response>();

	/** @param origin Where the app runs, which paths are on. */
	constructor(readonly origin: string) {}

	async match(key: string | { url: string }) {
		const address = this.toAddress(key);
		const answer = this.answers.get(address)?.clone();
		// Saved answers have the addresses that they were saved under.
		if (answer) Object.defineProperty(answer, "url", { value: address });
		return answer;
	}

	async put(key: string | { url: string }, response: Response) {
		this.answers.set(this.toAddress(key), response);
	}

	async keys() {
		return [...this.answers.keys()].map((url) => ({ url }));
	}

	async delete(key: string | { url: string }) {
		return this.answers.delete(this.toAddress(key));
	}

	/** The paths and searches of what's saved, in order. */
	paths() {
		return [...this.answers.keys()]
			.map((url) => url.slice(this.origin.length))
			.sort();
	}

	private toAddress(key: string | { url: string }) {
		return new URL(typeof key === "string" ? key : key.url, this.origin).href;
	}
}

/** Runs the service worker in a page of its own, with its own caches and network. */
function startWorker({
	network,
	delay = "none",
	origin = ORIGIN,
}: Options = {}) {
	const listeners = new Map<string, (event: unknown) => void>();
	const stores = new Map<string, FakeCache>();
	const asked: string[] = [];
	/** What the events wait for before they're over. */
	const lifetimes: Promise<void>[] = [];
	let release = () => {};
	const released = new Promise<void>((resolve) => {
		release = resolve;
	});
	const open = (name: string) => {
		const cache = stores.get(name) ?? new FakeCache(origin);
		stores.set(name, cache);
		return cache;
	};
	const context = createContext({
		self: {
			addEventListener: (type: string, listener: (event: unknown) => void) =>
				listeners.set(type, listener),
			skipWaiting: async () => {},
			clients: { claim: async () => {} },
		},
		location: new URL(origin),
		caches: {
			open: async (name: string) => open(name),
			keys: async () => [...stores.keys()],
			delete: async (name: string) => stores.delete(name),
		},
		fetch: (input: string | { url: string }) => {
			const url = new URL(
				typeof input === "string" ? input : input.url,
				origin,
			);
			asked.push(url.pathname + url.search);
			if (delay === "never") return new Promise(() => {});
			if (!network) return Promise.reject(new TypeError("Failed to fetch"));
			const body = network[url.pathname + url.search] ?? network[url.pathname];
			const response =
				body === undefined
					? new Response("Not found", { status: 404 })
					: new Response(body);
			return delay === "late"
				? released.then(() => response)
				: Promise.resolve(response);
		},
		// The network is as quick or as slow as each test says, so the service worker doesn't have to wait for it.
		setTimeout: (
			done: (value: unknown) => void,
			_ms: number,
			value: unknown,
		) => {
			if (delay !== "none") done(value);
		},
		Response,
		URL,
	});
	runInContext(SOURCE, context);

	return {
		pages: open("cogitator-pages"),
		files: open("cogitator-files"),
		asked,
		/** Calls a function that the service worker has. */
		call: <T>(name: string, ...args: unknown[]): T => context[name](...args),
		/** Lets a late network answer. */
		release,
		/** Waits until the events are over. */
		settle: () => Promise.all(lifetimes),
		/** Asks the service worker for an address, the way a page would, and waits for the answer. */
		async request(
			path: string,
			mode = "no-cors",
		): Promise<Response | undefined> {
			let answer: Promise<Response> | undefined;
			let pending = 0;
			let isDispatched = false;
			const extend = (promise: Promise<unknown>) => {
				pending++;
				const over = promise.then(
					() => {},
					() => {},
				);
				lifetimes.push(over.then(() => void pending--));
			};
			listeners.get("fetch")?.({
				request: { method: "GET", mode, url: origin + path },
				respondWith: (response: Promise<Response>) => {
					answer = response;
					extend(response);
				},
				waitUntil: (promise: Promise<unknown>) => {
					// Like browsers, once the event was handled and nothing keeps it going.
					if (isDispatched && pending === 0) {
						throw new Error("The event is over.");
					}
					extend(promise);
				},
			});
			isDispatched = true;
			const response = await answer;
			if (delay === "none") await Promise.all(lifetimes);
			return response;
		},
	};
}

function save(cache: FakeCache, files: Files) {
	for (const [path, body] of Object.entries(files)) {
		void cache.put(path, new Response(body));
	}
}

const PAGE = `<!DOCTYPE html><html><head>
<link rel="stylesheet" href="/_next/static/chunks/app.css">
<link rel="icon" href="/favicon.ico?favicon.1a2b.ico" sizes="48x48">
<script src="/_next/static/chunks/main.js" async></script>
</head><body>
<img srcset="/_next/image?url=%2F_next%2Fstatic%2Fmedia%2Fmark.3c4d.png&amp;w=32&amp;q=75 1x">
<script>self.__next_f.push([1,"[\\"/_next/static/chunks/page.js\\"]"])</script>
</body></html>`;

const SITE: Files = {
	"/": PAGE,
	"/_next/static/chunks/app.css":
		"@font-face{src:url(../media/font.5e6f.woff2) format('woff2')}.a{background:url(data:image/png;base64,AAAA)}",
	"/_next/static/chunks/main.js": 'import("static/chunks/lazy.js")',
	"/_next/static/chunks/page.js": "",
	"/_next/static/chunks/lazy.js":
		'new Worker(new URL("/_next/static/chunks/worker.js?params=1",import.meta.url))',
	"/_next/static/chunks/worker.js": "",
	"/_next/static/media/font.5e6f.woff2": "font",
	"/_next/static/media/mark.3c4d.png": "picture",
	"/favicon.ico?favicon.1a2b.ico": "icon",
};

/** What the page needs, with the files that those need in turn. */
const NEEDED = [
	"/_next/static/chunks/app.css",
	"/_next/static/chunks/lazy.js",
	"/_next/static/chunks/main.js",
	"/_next/static/chunks/page.js",
	"/_next/static/chunks/worker.js",
	"/_next/static/media/font.5e6f.woff2",
	"/_next/static/media/mark.3c4d.png",
	"/favicon.ico?favicon.1a2b.ico",
];

describe("The service worker", () => {
	test("finds the files that a page refers to", () => {
		const { call } = startWorker();
		const links = call<Set<string>>("findLinks", PAGE, new URL(ORIGIN));
		expect(Array.from(links).sort()).toEqual([
			`${ORIGIN}/_next/static/chunks/app.css`,
			`${ORIGIN}/_next/static/chunks/main.js`,
			`${ORIGIN}/_next/static/chunks/page.js`,
			`${ORIGIN}/_next/static/media/mark.3c4d.png`,
			`${ORIGIN}/favicon.ico?favicon.1a2b.ico`,
		]);
	});

	test("finds fonts in stylesheets, but not in scripts", () => {
		const { call } = startWorker();
		const style = "src:url(../media/font.woff2);background:url('data:x')";
		const find = (path: string) =>
			Array.from(call<Set<string>>("findLinks", style, new URL(path, ORIGIN)));
		expect(find("/_next/static/chunks/app.css")).toEqual([
			`${ORIGIN}/_next/static/media/font.woff2`,
		]);
		expect(find("/_next/static/chunks/main.js")).toEqual([]);
	});

	test("saves the built files whatever their addresses ask for", () => {
		const { call } = startWorker();
		const key = (path: string) =>
			call<string>("getFileKey", new URL(path, ORIGIN));
		expect(key("/_next/static/chunks/worker.js?params=1")).toBe(
			`${ORIGIN}/_next/static/chunks/worker.js`,
		);
		expect(key("/favicon.ico?favicon.1a2b.ico")).toBe(
			`${ORIGIN}/favicon.ico?favicon.1a2b.ico`,
		);
	});

	test("shows pages and links, but not the pictures of links", () => {
		const { call } = startWorker();
		const isPage = (path: string) =>
			call<boolean>("isPage", new URL(path, ORIGIN));
		expect(isPage("/")).toBe(true);
		expect(isPage("/terms")).toBe(true);
		expect(isPage("/fight/abc")).toBe(true);
		expect(isPage("/fight/abc/opengraph-image")).toBe(false);
		expect(isPage("/list/abc-1def")).toBe(true);
		expect(isPage("/list/abc-1def/opengraph-image")).toBe(false);
		expect(isPage("/api/trpc/fights.list")).toBe(false);
	});

	test("shows every page of the sitemap, but the best units need a connection", () => {
		const { call } = startWorker();
		const pages = sitemap().map(({ url }) => new URL(url).pathname);
		expect(pages).toContain("/how-it-works");
		const unsaved = pages.filter(
			(path) => !call<boolean>("isPage", new URL(path, ORIGIN)),
		);
		// There are far too many of them to save, and the app itself has the same.
		expect(unsaved).toContain(TARGETS_PATH);
		expect(unsaved.filter((path) => !path.startsWith(TARGETS_PATH))).toEqual(
			[],
		);
	});

	test("saves every file that the saved pages need, and deletes the others", async () => {
		const worker = startWorker({ network: SITE });
		save(worker.pages, { "/": PAGE });
		save(worker.files, {
			"/_next/static/chunks/old.js": "",
			"/_next/image?url=%2F_next%2Fstatic%2Fmedia%2Fmark.3c4d.png&w=64&q=75":
				"smaller",
			"/_next/image?url=%2F_next%2Fstatic%2Fmedia%2Fold.png&w=64&q=75": "old",
		});
		await worker.call("updateFiles");
		expect(worker.files.paths()).toEqual(
			[
				...NEEDED,
				// A smaller picture stays while its original is needed.
				"/_next/image?url=%2F_next%2Fstatic%2Fmedia%2Fmark.3c4d.png&w=64&q=75",
			].sort(),
		);
		expect(worker.pages.paths()).toContain("/offline-files.json");
	});

	test("loads nothing again while the pages need the same files", async () => {
		const worker = startWorker({ network: SITE });
		save(worker.pages, { "/": PAGE });
		await worker.call("updateFiles");
		const asked = worker.asked.length;
		await worker.call("updateFiles");
		expect(worker.asked.length).toBe(asked);
	});

	test("keeps the old files when it can't load the new ones", async () => {
		const worker = startWorker();
		save(worker.pages, { "/": PAGE });
		save(worker.files, { "/_next/static/chunks/old.js": "" });
		await worker.call("updateFiles");
		expect(worker.files.paths()).toEqual(["/_next/static/chunks/old.js"]);
		expect(worker.pages.paths()).not.toContain("/offline-files.json");
	});

	test("shows the saved page without a connection", async () => {
		const worker = startWorker();
		save(worker.pages, { "/": PAGE });
		const response = await worker.request("/", "navigate");
		expect(await response?.text()).toBe(PAGE);
	});

	test("opens links with the first page without a connection", async () => {
		const worker = startWorker();
		save(worker.pages, { "/": PAGE });
		for (const link of ["/fight/abc", "/list/abc-1def"]) {
			const response = await worker.request(link, "navigate");
			expect(await response?.text()).toBe(PAGE);
		}
	});

	test("shows the saved page when the network is too slow", async () => {
		const worker = startWorker({ delay: "never" });
		save(worker.pages, { "/units.json": "[]" });
		const response = await worker.request("/units.json");
		expect(await response?.text()).toBe("[]");
	});

	test("saves what the network sends too late to be shown", async () => {
		const worker = startWorker({
			network: { "/units.json": "[1]" },
			delay: "late",
		});
		save(worker.pages, { "/units.json": "[]" });
		const response = await worker.request("/units.json");
		expect(await response?.text()).toBe("[]");
		worker.release();
		await worker.settle();
		expect(await (await worker.pages.match("/units.json"))?.text()).toBe("[1]");
	});

	test("waits for the development server, which is slow the first time", async () => {
		const worker = startWorker({ delay: "never", origin: LOCAL });
		save(worker.pages, { "/": PAGE });
		const answer = await Promise.race([
			worker.request("/", "navigate").then(() => "saved page"),
			new Promise((resolve) => setTimeout(resolve, 50, "waiting")),
		]);
		expect(answer).toBe("waiting");
	});

	test("shows a fresh page and saves it, with its files", async () => {
		const worker = startWorker({ network: { ...SITE, "/units.json": "[1]" } });
		save(worker.pages, { "/": "old" });
		const response = await worker.request("/", "navigate");
		expect(await response?.text()).toBe(PAGE);
		expect(await (await worker.pages.match("/"))?.text()).toBe(PAGE);
		expect(await (await worker.pages.match("/units.json"))?.text()).toBe("[1]");
		expect(worker.files.paths()).toEqual(NEEDED);
	});

	test("gives the worker that plays out fights the address that it asked for", async () => {
		const worker = startWorker();
		save(worker.files, { "/_next/static/chunks/worker.js": "script" });
		const plain = await worker.request("/_next/static/chunks/worker.js");
		expect(plain?.url).toBe(`${ORIGIN}/_next/static/chunks/worker.js`);
		const asked = await worker.request(
			"/_next/static/chunks/worker.js?params=1",
		);
		// Without an address of its own, the answer gets the one that was asked for.
		expect(asked?.url).toBe("");
		expect(await asked?.text()).toBe("script");
	});

	test("shows a picture in its original size without a connection", async () => {
		const worker = startWorker();
		save(worker.files, { "/_next/static/media/mark.3c4d.png": "picture" });
		const response = await worker.request(
			"/_next/image?url=%2F_next%2Fstatic%2Fmedia%2Fmark.3c4d.png&w=32&q=75",
		);
		expect(await response?.text()).toBe("picture");
	});
});
