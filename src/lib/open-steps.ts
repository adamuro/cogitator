/** Where the state of an entry in the browser's history says what's open at it. */
const KEY = "cogitator";

/** What's open at an entry in the browser's history. */
interface Mark {
	/** The place of the page's step, which is 0 for its first one. */
	page: number;
	/** How many windows, menus and the like are open on top of it. */
	open: number;
}

/** A page with steps of its own, which the player can go back from and forward to. */
export interface PageSteps {
	/** Shows the step at a place. Returns false if there's none. */
	goTo: (place: number) => boolean;
	/** Shows its first step, without any others. */
	restart: () => void;
}

/** Something that's open on top of the page, such as a window or a menu. */
interface Step {
	/** Takes it back. */
	onBack: () => void;
	/** How many windows it's in. */
	depth: number;
	/** Whether it's one of those that open right now, all at once. */
	isNew: boolean;
}

/** What it needs of the browser. */
export interface Browser {
	history: Pick<
		History,
		"state" | "pushState" | "replaceState" | "go" | "scrollRestoration"
	>;
	/** Says whether the entry before this one is the site's too. Older browsers don't have it. */
	navigation?: Pick<Navigation, "canGoBack">;
	addEventListener: (type: "popstate", listener: () => void) => void;
}

/**
 * Has going back, which phones do with a button or a swipe, close what the player opened last instead of leaving the
 * app. For that, the browser's history has an entry for each step that's open: the windows and menus, and the steps of
 * the page itself, such as the choice of a unit. An entry comes with each step, and goes once the player closes it in
 * the app.
 */
export class OpenSteps {
	/** The steps on top of the page, the last one at the end. */
	private readonly steps: Step[] = [];
	/** The page on show, if it has steps of its own. */
	private page: PageSteps | null = null;
	/** The place of the step that it shows. */
	private place = 0;
	/** Whether the browser is on its way to an earlier entry, since steps closed in the app. */
	private isReturning = false;
	private isPlanned = false;

	constructor(private readonly browser: Browser) {
		browser.addEventListener("popstate", () => this.arrive());
	}

	/**
	 * Adds a step on top of the others.
	 * @param onBack Called once the player goes back from it.
	 * @param depth How many windows it's in. If a window opens with a step inside it, React adds the one inside first, which
	 * belongs on top all the same.
	 * @returns A function that takes it away, once it's closed.
	 */
	add(onBack: () => void, depth: number): () => void {
		const step = { onBack, depth, isNew: true };
		const inside = this.steps.findIndex(
			(other) => other.isNew && other.depth > depth,
		);
		this.steps.splice(inside < 0 ? this.steps.length : inside, 0, step);
		this.plan();
		return () => {
			const index = this.steps.indexOf(step);
			if (index < 0) return;
			this.steps.splice(index, 1);
			this.plan();
		};
	}

	/**
	 * Follows a page with steps of its own from now on. If the player comes back to it from another page, it shows the
	 * step that they left it at.
	 * @param place The place of the step that it shows.
	 * @returns A function that no longer follows it, once it's gone.
	 */
	follow(page: PageSteps, place: number): () => void {
		this.page = page;
		this.place = place;
		const mark = this.read();
		if (mark) this.show(mark);
		else {
			page.restart();
			this.place = 0;
		}
		this.plan();
		return () => {
			if (this.page === page) this.page = null;
		};
	}

	/** Says that the page shows another one of its steps. */
	movePage(place: number) {
		if (place === this.place) return;
		this.place = place;
		this.plan();
	}

	/** Shows what was open at the entry that the player went back or forward to. */
	private arrive() {
		const mark = this.read();
		// What closed in the app is closed already.
		if (this.isReturning) this.isReturning = false;
		else if (mark) this.show(mark);
		this.plan();
		// So that the page is where it was once the player reloads it, or returns to it from another one. Safari only decides
		// whether to scroll after this, which it shouldn't now.
		setTimeout(() => {
			this.browser.history.scrollRestoration = "auto";
		});
	}

	/**
	 * Closes what was opened after the entry, the last one first, and then has the page go back to its step. Forward, only
	 * the steps of the page can show again.
	 */
	private show({ page, open }: Mark) {
		const count = page + open;
		while (this.steps.length > 0 && this.place + this.steps.length > count) {
			this.steps.pop()?.onBack();
		}
		if (this.steps.length > 0) return;
		const place = Math.min(count, Math.max(page, this.place));
		if (place !== this.place && this.page?.goTo(place)) this.place = place;
	}

	/** Changes the entries once everything that opens and closes together has, so that one can take another's place. */
	private plan() {
		if (this.isPlanned) return;
		this.isPlanned = true;
		queueMicrotask(() => {
			this.isPlanned = false;
			for (const step of this.steps) step.isNew = false;
			this.changeEntries();
		});
	}

	/** Goes back to the entry for the last step that's still open, or adds those that are missing. */
	private changeEntries() {
		// The browser would lose entries that are added while it's on its way to another one.
		if (this.isReturning) return;
		const { history, navigation } = this.browser;
		const mark = this.read();
		// Until the page is there, the entry says which of its steps it's for.
		const page = this.page ? this.place : (mark?.page ?? 0);
		const count = page + this.steps.length;
		let current = mark ? mark.page + mark.open : 0;
		// Chrome puts an entry in the place of the one before it if it's added while the page is about to load again. With
		// nothing left before it, going back would leave the app.
		if (navigation?.canGoBack === false) current = Math.min(current, count);
		if (current > count) {
			this.isReturning = true;
			history.go(count - current);
			return;
		}
		try {
			if (this.page || count > 0) this.write("replaceState", current, page);
			for (let place = current + 1; place <= count; place++) {
				// Closing a window leaves the page where the player scrolled it to in the meantime.
				history.scrollRestoration = "manual";
				this.write("pushState", place, page);
				history.scrollRestoration = "auto";
			}
		} catch {
			// Safari only lets a page change them so often in a while. Going back then closes several steps at once.
		}
	}

	/**
	 * Says what's open at the entry that the browser is at, or adds one.
	 * @param place Which entry of the app it is, with 0 for the first one.
	 * @param page The place of the step that the page shows, which the entries before it are for.
	 */
	private write(
		change: "pushState" | "replaceState",
		place: number,
		page: number,
	) {
		const { history } = this.browser;
		const mark = {
			page: Math.min(place, page),
			open: Math.max(place - page, 0),
		};
		const before = this.read();
		const isSame = before?.page === mark.page && before.open === mark.open;
		if (change === "replaceState" && isSame) return;
		const state: unknown = history.state;
		// Next.js keeps its own state there too.
		history[change]({ ...(isRecord(state) && state), [KEY]: mark }, "");
	}

	/** Reads what's open at the entry that the browser is at, or null if it isn't one of the app's. */
	private read(): Mark | null {
		const state: unknown = this.browser.history.state;
		const mark = isRecord(state) ? state[KEY] : null;
		return isRecord(mark) &&
			typeof mark.page === "number" &&
			typeof mark.open === "number"
			? { page: mark.page, open: mark.open }
			: null;
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}
