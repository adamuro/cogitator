import { runInNewContext } from "node:vm";
import { describe, expect, it } from "@jest/globals";
import { SITE_BACKGROUND, SITE_LIGHT_BACKGROUND } from "../site";
import { THEME_KEY } from "../storage";
import {
	DARK_DEVICES,
	getAddressBarColor,
	getOtherTheme,
	getThemeToKeep,
	LIGHT_DEVICES,
	THEME_SCRIPT,
	toTheme,
} from "../theme";

describe("switching the theme", () => {
	it("goes to the other theme", () => {
		expect(getOtherTheme("light")).toBe("dark");
		expect(getOtherTheme("dark")).toBe("light");
	});

	it("keeps a theme that isn't the device's", () => {
		expect(getThemeToKeep("light", "dark")).toBe("light");
		expect(getThemeToKeep("dark", "light")).toBe("dark");
	});

	it("keeps nothing once it's back to the device's own, so that the page follows the device again", () => {
		expect(getThemeToKeep("light", "light")).toBeNull();
		expect(getThemeToKeep("dark", "dark")).toBeNull();
	});

	it("only reads the themes that it keeps", () => {
		expect(toTheme("light")).toBe("light");
		expect(toTheme("dark")).toBe("dark");
		expect(toTheme("Dark")).toBeNull();
		expect(toTheme("")).toBeNull();
		expect(toTheme(null)).toBeNull();
		expect(toTheme(undefined)).toBeNull();
	});
});

interface Meta {
	id?: string;
	name?: string;
	media?: string;
	content: string;
}

/** Runs the script of the page's head with a browser that keeps the given value, and returns what it changed. */
function runScript(stored: string | null, { isBlocked = false } = {}) {
	const dataset: Record<string, string> = {};
	const metas: Meta[] = [
		{
			name: "theme-color",
			media: LIGHT_DEVICES,
			content: SITE_LIGHT_BACKGROUND,
		},
		{ name: "theme-color", media: DARK_DEVICES, content: SITE_BACKGROUND },
	];
	/** The head's colours for the address bar, which an element can be put before. */
	const place = (meta: Meta) =>
		Object.assign(meta, {
			before: (added: Meta) =>
				metas.splice(metas.indexOf(meta), 0, place(added)),
		});
	metas.forEach(place);
	const localStorage = {
		getItem(key: string) {
			if (isBlocked) throw new Error("The browser doesn't allow it");
			return key === THEME_KEY ? stored : null;
		},
	};
	const document = {
		documentElement: { dataset },
		createElement: () => ({ content: "" }),
		querySelector: (selector: string) =>
			selector === 'meta[name="theme-color"]' ? metas[0] : null,
		head: { append: (meta: Meta) => metas.push(place(meta)) },
	};
	runInNewContext(THEME_SCRIPT, { localStorage, document });
	return {
		theme: dataset.theme,
		bars: metas.map(({ id, media, content }) => ({ id, media, content })),
	};
}

const DEVICE_BARS = [
	{ id: undefined, media: LIGHT_DEVICES, content: SITE_LIGHT_BACKGROUND },
	{ id: undefined, media: DARK_DEVICES, content: SITE_BACKGROUND },
];

describe("the colour of the address bar", () => {
	it("is the page's, in other text than the device's colours, which React would take for its own", () => {
		expect(getAddressBarColor("light")).toBe("#FFFFFF");
		expect(getAddressBarColor("dark")).toBe("#0B0C0E");
		expect(getAddressBarColor("light")).not.toBe(SITE_LIGHT_BACKGROUND);
		expect(getAddressBarColor("dark")).not.toBe(SITE_BACKGROUND);
	});
});

describe("the script that shows the theme before the page", () => {
	it("shows a theme that the browser keeps, with the address bar in its colour first", () => {
		expect(runScript("light")).toEqual({
			theme: "light",
			bars: [
				{ id: "theme-color", media: undefined, content: "#FFFFFF" },
				...DEVICE_BARS,
			],
		});
		expect(runScript("dark")).toEqual({
			theme: "dark",
			bars: [
				{ id: "theme-color", media: undefined, content: "#0B0C0E" },
				...DEVICE_BARS,
			],
		});
	});

	it("leaves the page to follow the device otherwise", () => {
		const following = { theme: undefined, bars: DEVICE_BARS };
		expect(runScript(null)).toEqual(following);
		expect(runScript("sepia")).toEqual(following);
		expect(runScript("light", { isBlocked: true })).toEqual(following);
	});
});
