/**
 * The light and the dark page. The page follows the device at first, and the player can switch to the other theme,
 * which the browser keeps while it isn't the device's own. The styles read the device's setting themselves, and a theme
 * that the player switched to as an attribute of the page.
 */
import { SITE_BACKGROUND, SITE_LIGHT_BACKGROUND } from "@/lib/site";
import { THEME_KEY } from "@/lib/storage";

export type Theme = "light" | "dark";

/** The media queries of devices that are set to light or dark. */
export const LIGHT_DEVICES = "(prefers-color-scheme: light)";
export const DARK_DEVICES = "(prefers-color-scheme: dark)";

/** The colour of the page in each theme, which phones give their address bars. */
export const THEME_BACKGROUNDS: Record<Theme, string> = {
	light: SITE_LIGHT_BACKGROUND,
	dark: SITE_BACKGROUND,
};

export function getOtherTheme(theme: Theme): Theme {
	return theme === "light" ? "dark" : "light";
}

/** What the browser keeps once the player switches to a theme: nothing if it's the device's own, which the page follows. */
export function getThemeToKeep(theme: Theme, device: Theme): Theme | null {
	return theme === device ? null : theme;
}

/** The theme that the browser keeps, if it's one. */
export function toTheme(value: string | null | undefined): Theme | null {
	return value === "light" || value === "dark" ? value : null;
}

/**
 * The colour of the address bar for a theme that the player switched to. Phones take the first colour that suits them,
 * so it comes before those for the device's settings, which stay as React put them.
 */
const ADDRESS_BAR_ID = "theme-color";

/**
 * The colour for the address bar in capitals, unlike the colours of the device's settings. When React takes over the
 * page, it takes a colour with the same text for one of its own, and would remove it with the next page.
 */
export function getAddressBarColor(theme: Theme) {
	return THEME_BACKGROUNDS[theme].toUpperCase();
}

/**
 * Shows the theme that the browser keeps before the page is, with the address bars of phones in its colour. It only
 * reads it, as the browser may not allow that.
 */
export const THEME_SCRIPT = `try{var t=localStorage.getItem(${JSON.stringify(THEME_KEY)});if(t==="light"||t==="dark"){document.documentElement.dataset.theme=t;var m=document.createElement("meta");m.id=${JSON.stringify(ADDRESS_BAR_ID)};m.name="theme-color";m.content=t==="light"?${JSON.stringify(getAddressBarColor("light"))}:${JSON.stringify(getAddressBarColor("dark"))};var f=document.querySelector('meta[name="theme-color"]');f?f.before(m):document.head.append(m)}}catch{}`;

/** What tells the switches that the player changed the theme. */
const THEME_CHANGE = "cogitator-theme-change";

function getDeviceTheme(): Theme {
	return matchMedia(LIGHT_DEVICES).matches ? "light" : "dark";
}

/** The theme that the page shows, which only the browser knows. */
export function getShownTheme(): Theme {
	return toTheme(document.documentElement.dataset.theme) ?? getDeviceTheme();
}

/** Calls back whenever the page may show another theme: the player switched, or the device changed. */
export function subscribeToTheme(onChange: () => void) {
	const devices = matchMedia(LIGHT_DEVICES);
	devices.addEventListener("change", onChange);
	window.addEventListener(THEME_CHANGE, onChange);
	return () => {
		devices.removeEventListener("change", onChange);
		window.removeEventListener(THEME_CHANGE, onChange);
	};
}

/** Switches the page to the other theme, and keeps it in the browser unless it's the device's own. */
export function switchTheme() {
	const root = document.documentElement;
	const device = getDeviceTheme();
	const kept = getThemeToKeep(getOtherTheme(getShownTheme()), device);

	// All colours change at once, rather than those of buttons after the rest. Only the knob of the switch moves.
	const still = document.createElement("style");
	still.textContent =
		":not([data-theme-motion]),::before,::after{transition:none!important}";
	document.head.append(still);

	if (kept) root.dataset.theme = kept;
	else delete root.dataset.theme;
	colourAddressBar(kept);

	// Measuring the page makes the browser give everything its new colours now, while nothing moves to them.
	document.body.offsetHeight;
	requestAnimationFrame(() => still.remove());
	window.dispatchEvent(new Event(THEME_CHANGE));

	try {
		if (kept) localStorage.setItem(THEME_KEY, kept);
		else localStorage.removeItem(THEME_KEY);
	} catch {
		// The page keeps the theme until it's opened again.
	}
}

/** Gives the address bars of phones the colour of a theme that the player switched to, or else of the device's. */
function colourAddressBar(theme: Theme | null) {
	const shown = document.getElementById(ADDRESS_BAR_ID);
	if (!theme) {
		shown?.remove();
		return;
	}
	const meta =
		shown instanceof HTMLMetaElement ? shown : document.createElement("meta");
	meta.id = ADDRESS_BAR_ID;
	meta.name = "theme-color";
	meta.content = getAddressBarColor(theme);
	if (!meta.isConnected) {
		const first = document.querySelector('meta[name="theme-color"]');
		if (first) first.before(meta);
		else document.head.append(meta);
	}
}
