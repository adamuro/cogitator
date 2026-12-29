import { describe, expect, it } from "@jest/globals";
import { type Browser, OpenSteps, type PageSteps } from "../open-steps";

interface Entry {
	state: unknown;
	scrollRestoration: ScrollRestoration;
}

/** A browser that goes to another entry a moment after it's asked to, as real ones do. */
class FakeBrowser implements Browser {
	entries: Entry[] = [{ state: { router: "tree" }, scrollRestoration: "auto" }];
	place = 0;
	/** Whether the player went back from the first entry, which leaves the app. */
	hasLeft = false;
	private readonly listeners: (() => void)[] = [];
	/** The entries that it's on its way to. */
	private readonly targets: number[] = [];

	readonly history = this.createHistory();
	readonly navigation = this.createNavigation();

	addEventListener(_type: "popstate", listener: () => void) {
		this.listeners.push(listener);
	}

	/** The entry that it's at. */
	get entry(): Entry {
		const entry = this.entries[this.place];
		if (!entry) throw new Error("There's no entry here.");
		return entry;
	}

	/** Waits until everything that's on its way is there. */
	async wait() {
		await Promise.resolve();
		for (let to = this.targets.shift(); to !== undefined; ) {
			if (to < 0) this.hasLeft = true;
			else if (to < this.entries.length) {
				this.place = to;
				for (const listener of this.listeners) listener();
				await Promise.resolve();
			}
			to = this.targets.shift();
		}
	}

	async press(button: "back" | "forward") {
		this.history.go(button === "back" ? -1 : 1);
		await this.wait();
	}

	/** Goes to a page of the app that has no steps, or to this one from there, as a link does. */
	follow() {
		this.entries.length = this.place + 1;
		this.entries.push({ state: { router: "tree" }, scrollRestoration: "auto" });
		this.place += 1;
	}

	private createNavigation(): Browser["navigation"] {
		const browser = this;
		return {
			get canGoBack() {
				return browser.place > 0;
			},
		};
	}

	private createHistory(): Browser["history"] {
		const browser = this;
		return {
			get state() {
				return browser.entry.state;
			},
			get scrollRestoration() {
				return browser.entry.scrollRestoration;
			},
			set scrollRestoration(value) {
				browser.entry.scrollRestoration = value;
			},
			pushState(state) {
				const { scrollRestoration } = browser.entry;
				browser.entries.length = browser.place + 1;
				browser.entries.push({ state, scrollRestoration });
				browser.place += 1;
			},
			replaceState(state) {
				browser.entry.state = state;
			},
			go(by = 0) {
				browser.targets.push(browser.place + by);
			},
		};
	}
}

/** A window or a menu, which says whether it's open. */
class FakeWindow {
	isOpen = false;
	private close: (() => void) | undefined;

	/** @param depth How many other windows it's in. */
	constructor(
		private readonly steps: OpenSteps,
		private readonly depth = 0,
	) {}

	open() {
		this.isOpen = true;
		this.close = this.steps.add(() => {
			this.isOpen = false;
		}, this.depth);
	}

	/** Closes it the way that its own button does. */
	dismiss() {
		this.isOpen = false;
		this.close?.();
	}
}

/** A page that has some steps, and shows one of them. */
class FakePage implements PageSteps {
	place = 0;
	count = 1;
	private leave: (() => void) | undefined;

	constructor(private readonly steps: OpenSteps) {}

	appear() {
		this.leave = this.steps.follow(this, this.place);
	}

	disappear() {
		this.leave?.();
	}

	goOn() {
		this.place += 1;
		this.count = this.place + 1;
		this.steps.movePage(this.place);
	}

	/** Goes to another step in the app, such as with a button of its own. */
	show(place: number) {
		this.place = place;
		this.steps.movePage(place);
	}

	goTo(place: number) {
		if (place >= this.count) return false;
		this.place = place;
		return true;
	}

	restart() {
		this.place = 0;
		this.count = 1;
	}
}

function start() {
	const browser = new FakeBrowser();
	const steps = new OpenSteps(browser);
	return { browser, steps };
}

async function startPage() {
	const { browser, steps } = start();
	const page = new FakePage(steps);
	page.appear();
	await browser.wait();
	return { browser, steps, page };
}

describe("windows and menus", () => {
	it("close one after the other as the player goes back, before they leave", async () => {
		const { browser, steps } = start();
		const [menu, window] = [new FakeWindow(steps), new FakeWindow(steps)];
		menu.open();
		await browser.wait();
		window.open();
		await browser.wait();
		expect(browser.place).toBe(2);

		await browser.press("back");
		expect([menu.isOpen, window.isOpen]).toEqual([true, false]);
		await browser.press("back");
		expect([menu.isOpen, window.isOpen]).toEqual([false, false]);
		expect(browser.hasLeft).toBe(false);
		await browser.press("back");
		expect(browser.hasLeft).toBe(true);
	});

	it("close after what's in them, even if that says first that it's open", async () => {
		const { browser, steps } = start();
		const window = new FakeWindow(steps);
		const inside = new FakeWindow(steps, 1);
		inside.open();
		window.open();
		await browser.wait();
		expect(browser.place).toBe(2);

		await browser.press("back");
		expect([window.isOpen, inside.isOpen]).toEqual([true, false]);
		await browser.press("back");
		expect([window.isOpen, inside.isOpen]).toEqual([false, false]);
		expect(browser.hasLeft).toBe(false);
	});

	it("close before what's in another one, if they opened after it", async () => {
		const { browser, steps } = start();
		const window = new FakeWindow(steps);
		const inside = new FakeWindow(steps, 1);
		window.open();
		inside.open();
		await browser.wait();
		const last = new FakeWindow(steps);
		last.open();
		await browser.wait();

		await browser.press("back");
		const windows = [window, inside, last];
		expect(windows.map(({ isOpen }) => isOpen)).toEqual([true, true, false]);
		await browser.press("back");
		expect(windows.map(({ isOpen }) => isOpen)).toEqual([true, false, false]);
	});

	it("take their entry with them once they're closed in the app", async () => {
		const { browser, steps } = start();
		const window = new FakeWindow(steps);
		window.open();
		await browser.wait();
		window.dismiss();
		await browser.wait();
		expect(browser.place).toBe(0);
		await browser.press("back");
		expect(browser.hasLeft).toBe(true);
	});

	it("take each other's place without going back in between", async () => {
		const { browser, steps } = start();
		const [first, second] = [new FakeWindow(steps), new FakeWindow(steps)];
		first.open();
		await browser.wait();
		const { entries } = browser;
		first.dismiss();
		second.open();
		await browser.wait();
		expect(browser.place).toBe(1);
		expect(browser.entries).toBe(entries);

		await browser.press("back");
		expect(second.isOpen).toBe(false);
		expect(browser.hasLeft).toBe(false);
	});

	it("can open while the browser is still on its way back from another one", async () => {
		const { browser, steps } = start();
		const [first, second] = [new FakeWindow(steps), new FakeWindow(steps)];
		first.open();
		await browser.wait();
		first.dismiss();
		// The entry is on its way out, but still there.
		await Promise.resolve();
		second.open();
		await browser.wait();
		expect(browser.place).toBe(1);

		await browser.press("back");
		expect(second.isOpen).toBe(false);
		expect(browser.hasLeft).toBe(false);
	});

	it("all close when the player goes back several entries at once", async () => {
		const { browser, steps } = start();
		const windows = [1, 2, 3].map(() => new FakeWindow(steps));
		for (const window of windows) {
			window.open();
			await browser.wait();
		}
		browser.history.go(-2);
		await browser.wait();
		expect(windows.map(({ isOpen }) => isOpen)).toEqual([true, false, false]);
	});

	it("don't open again as the player goes forward, which goes back to where they were", async () => {
		const { browser, steps } = start();
		const window = new FakeWindow(steps);
		window.open();
		await browser.wait();
		await browser.press("back");
		await browser.press("forward");
		expect(window.isOpen).toBe(false);
		expect(browser.place).toBe(0);
	});

	it("leave the page where it's scrolled to, but not when it's opened again", async () => {
		const { browser, steps } = start();
		const window = new FakeWindow(steps);
		window.open();
		await browser.wait();
		expect(
			browser.entries.map(({ scrollRestoration }) => scrollRestoration),
		).toEqual(["manual", "auto"]);
		window.dismiss();
		await browser.wait();
		expect(browser.entry.scrollRestoration).toBe("manual");
		await new Promise((resolve) => setTimeout(resolve));
		expect(browser.entry.scrollRestoration).toBe("auto");
	});

	it("leave what Next.js keeps in the history as it was", async () => {
		const { browser, steps } = start();
		new FakeWindow(steps).open();
		await browser.wait();
		for (const { state } of browser.entries) {
			expect(state).toMatchObject({ router: "tree" });
		}
	});

	it("still close if the browser has had enough of new entries", async () => {
		const { browser, steps } = start();
		const [first, second] = [new FakeWindow(steps), new FakeWindow(steps)];
		first.open();
		await browser.wait();
		const { pushState } = browser.history;
		browser.history.pushState = () => {
			throw new Error("SecurityError");
		};
		second.open();
		await browser.wait();
		browser.history.pushState = pushState;
		await browser.press("back");
		expect([first.isOpen, second.isOpen]).toEqual([false, false]);
		expect(browser.hasLeft).toBe(false);
	});
});

describe("the steps of a page", () => {
	it("show again as the player goes back and forward", async () => {
		const { browser, page } = await startPage();
		page.goOn();
		await browser.wait();
		page.goOn();
		await browser.wait();

		await browser.press("back");
		expect(page.place).toBe(1);
		await browser.press("back");
		expect(page.place).toBe(0);
		await browser.press("forward");
		await browser.press("forward");
		expect(page.place).toBe(2);
		await browser.press("forward");
		expect(page.place).toBe(2);
		expect(browser.hasLeft).toBe(false);
	});

	it("come below the windows that are open on them", async () => {
		const { browser, steps, page } = await startPage();
		page.goOn();
		await browser.wait();
		const window = new FakeWindow(steps);
		window.open();
		await browser.wait();

		await browser.press("back");
		expect([page.place, window.isOpen]).toEqual([1, false]);
		await browser.press("back");
		expect(page.place).toBe(0);
	});

	it("take the place of a window that they were chosen in", async () => {
		const { browser, steps, page } = await startPage();
		const [menu, window] = [new FakeWindow(steps), new FakeWindow(steps)];
		menu.open();
		await browser.wait();
		window.open();
		await browser.wait();
		menu.dismiss();
		window.dismiss();
		page.goOn();
		await browser.wait();
		expect(browser.place).toBe(1);

		await browser.press("back");
		expect(page.place).toBe(0);
		await browser.press("forward");
		expect(page.place).toBe(1);
	});

	it("go back several at once, as with a button of the page", async () => {
		const { browser, page } = await startPage();
		for (let count = 0; count < 4; count++) {
			page.goOn();
			await browser.wait();
		}
		page.show(1);
		await browser.wait();
		expect(browser.place).toBe(1);
		await browser.press("back");
		expect(page.place).toBe(0);
	});

	it("come back with their page, once the player returns to it from another one", async () => {
		const { browser, page } = await startPage();
		page.goOn();
		await browser.wait();
		page.goOn();
		await browser.wait();
		page.disappear();
		browser.follow();

		await browser.press("back");
		page.appear();
		await browser.wait();
		expect([page.place, browser.place]).toEqual([2, 2]);
		await browser.press("back");
		expect(page.place).toBe(1);
	});

	it("show the one that the player returns to, if they go back further at once", async () => {
		const { browser, page } = await startPage();
		page.goOn();
		await browser.wait();
		page.goOn();
		await browser.wait();
		page.disappear();
		browser.follow();

		browser.history.go(-2);
		await browser.wait();
		page.appear();
		await browser.wait();
		expect([page.place, browser.place]).toEqual([1, 1]);
	});

	it("start over once a link leads to the page", async () => {
		const { browser, page } = await startPage();
		page.goOn();
		await browser.wait();
		page.disappear();
		browser.follow();
		browser.follow();
		page.appear();
		await browser.wait();
		expect([page.place, page.count]).toEqual([0, 1]);
		expect(browser.place).toBe(3);
	});

	it("are gone once the page is loaded again, with their entries", async () => {
		const { browser, page } = await startPage();
		page.goOn();
		await browser.wait();
		page.goOn();
		await browser.wait();

		const loaded = new FakePage(new OpenSteps(browser));
		loaded.appear();
		await browser.wait();
		expect(loaded.place).toBe(0);
		expect(browser.place).toBe(0);
		// Forward leads to steps that aren't there anymore.
		await browser.press("forward");
		expect([loaded.place, browser.place]).toEqual([0, 0]);
	});

	it("don't lead out of the app if the browser lost the entry before them", async () => {
		const { browser, page } = await startPage();
		page.goOn();
		await browser.wait();
		browser.entries.shift();
		browser.place = 0;

		const loaded = new FakePage(new OpenSteps(browser));
		loaded.appear();
		await browser.wait();
		expect(browser.hasLeft).toBe(false);
		// What opens next has an entry to go back to.
		loaded.goOn();
		await browser.wait();
		await browser.press("back");
		expect([loaded.place, browser.hasLeft]).toEqual([0, false]);
	});
});

/** Numbers that look random, but are the same each time. */
function* createNumbers(seed: number): Generator<number, never> {
	let state = seed;
	while (true) {
		state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
		yield state / 2_147_483_648;
	}
}

it("keeps an entry for each step, whatever the player does", async () => {
	for (let seed = 1; seed <= 200; seed++) {
		const numbers = createNumbers(seed);
		const random = (below: number) => Math.floor(numbers.next().value * below);
		const { browser, steps, page } = await startPage();
		const windows: FakeWindow[] = [];
		const getOpen = () => windows.filter(({ isOpen }) => isOpen);
		const getCount = () => page.place + getOpen().length;

		for (let turn = 0; turn < 40 && !browser.hasLeft; turn++) {
			const before = { count: getCount(), open: getOpen().length };
			const press = random(6);
			if (press === 0) {
				const window = new FakeWindow(steps);
				windows.push(window);
				window.open();
			} else if (press === 1) getOpen().at(-1)?.dismiss();
			else if (press === 2) {
				// Choosing something closes the windows that it's in.
				for (const window of getOpen()) window.dismiss();
				page.goOn();
			} else if (press === 3) page.show(random(page.place + 1));
			// The player can be faster than the browser.
			if (random(3) > 0) await browser.wait();
			if (press < 4) continue;

			await browser.wait();
			before.count = getCount();
			before.open = getOpen().length;
			await browser.press(press === 4 ? "back" : "forward");
			if (press === 4) {
				expect(browser.hasLeft).toBe(before.count === 0);
				expect(getCount()).toBe(Math.max(before.count - 1, 0));
			} else {
				expect(getOpen().length).toBe(before.open);
			}
		}
		await browser.wait();
		expect(browser.place).toBe(getCount());
	}
});
