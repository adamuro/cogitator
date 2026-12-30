import {
	type APIResponse,
	test as base,
	expect,
	type Locator,
	type Page,
} from "@playwright/test";
import type { Side } from "@/battle/types";
import { BATTLE_KEY } from "@/lib/storage";
import { CATALOGUE, DETAILS } from "./catalogue";

/** What errors name if a test made the app crash, see breakFight(), or opened a page that isn't there. */
export const ON_PURPOSE = "brokenOnPurpose";

/** Notes every error in the console, since a page can look right and still have some. */
export function noteErrors(page: Page): string[] {
	const errors: string[] = [];
	page.on("pageerror", ({ message }) => errors.push(message));
	page.on("console", (message) => {
		if (message.type() !== "error") return;
		// Browsers don't say in the text what they couldn't load.
		errors.push(`${message.text()} (${message.location().url})`);
	});
	return errors;
}

/**
 * A test in a browser, which has the units of the tests in place of the real ones. It fails if there's an error in the
 * console, unless it's there on purpose.
 */
export const test = base.extend({
	page: async ({ page }, use) => {
		const errors = noteErrors(page);
		await page.route("/units.json", (route) =>
			route.fulfill({ json: CATALOGUE }),
		);
		await page.route("/details.json", (route) =>
			route.fulfill({ json: DETAILS }),
		);
		await use(page);
		expect(
			errors.filter((error) => !error.includes(ON_PURPOSE)),
			"errors in the console",
		).toEqual([]);
	},
});

export { expect };

/** Opens the first page, and waits for its units, which are there once it answers to the player. */
export async function openApp(page: Page) {
	await page.goto("/");
	await expect(page.getByRole("option").first()).toBeVisible();
}

/** Chooses a unit on the first page, by its army and its name. */
export async function chooseUnit(page: Page, army: string, name: string) {
	await page.getByRole("option", { name: army }).click();
	await page.getByRole("option", { name }).click();
}

/** Opens the app with the Hellblasters shooting at the Nobz. */
export async function openFight(page: Page) {
	await openApp(page);
	await chooseUnit(page, "Space Marines", "Hellblaster Squad");
	await chooseUnit(page, "Orks", "Nobz");
	await expect(getFigure(page, "destroyed")).toBeVisible();
}

/**
 * Opens a link to a fight or a list that a player shared, and waits until the app answers to them. The server sends the
 * result of a fight with the page, and the address is the app's own again once the app has taken over.
 */
export async function openLink(page: Page, link: string) {
	await page.goto(link);
	await page.waitForURL("/");
}

/** Gets the picture in the preview of a link to the page that's open. It has the address of the live site. */
export async function getPicture(page: Page): Promise<APIResponse> {
	const picture = page.locator("meta[property='og:image']");
	const address = new URL((await picture.getAttribute("content")) ?? "");
	return page.request.get(address.pathname + address.search);
}

/** Opens the app again with an attacker that it can't show, as a fight from another version could have. */
export async function breakFight(page: Page) {
	await page.evaluate(
		([key, broken]) => {
			const battle = JSON.parse(localStorage.getItem(key) ?? "");
			battle.attacker.models[0].name = { [broken]: true };
			localStorage.setItem(key, JSON.stringify(battle));
		},
		[BATTLE_KEY, ON_PURPOSE] as const,
	);
	await page.reload();
	await seeCrash(page);
}

/** Waits for the page of a crash. Phones show the result until the player opens the settings of the attacker. */
export async function seeCrash(page: Page) {
	const failure = page.getByRole("heading", {
		name: "The Cogitator has failed",
	});
	const show = page.getByRole("button", { name: "Show the attacker" });
	await expect(failure.or(show)).toBeVisible();
	if (await show.isVisible()) {
		await expect(getFigure(page, "destroyed")).toBeVisible();
		await show.click();
	}
	await expect(failure).toBeVisible();
}

/** Unfolds the settings of a unit, which phones have folded at first. */
export async function showPanel(page: Page, side: Side) {
	const show = page.getByRole("button", { name: `Show the ${side}` });
	if (await show.isVisible()) await show.click();
}

/** Who fights whom, which is the name of the page for screen readers. */
export function getFight(page: Page): Locator {
	return page.getByRole("heading", { level: 1 });
}

/** A number of the result, by what's below it, such as "destroyed". */
export function getFigure(page: Page, label: string): Locator {
	return page
		.locator("section")
		.filter({
			has: page.getByRole("heading", { level: 3, name: "Result", exact: true }),
		})
		.locator("dl > div")
		.filter({ has: page.getByText(label, { exact: true }) })
		.locator("dd");
}

/** The text of what's on show, once it's there. */
export async function read(locator: Locator): Promise<string> {
	return (await locator.textContent())?.trim() ?? "";
}

/** Holds back what the page asks for at some addresses, until the test calls the function that this returns. */
export async function holdBack(
	page: Page,
	url: Parameters<Page["route"]>[0],
): Promise<() => void> {
	let send = () => {};
	const isSent = new Promise<void>((resolve) => {
		send = resolve;
	});
	await page.route(url, async (route) => {
		await isSent;
		await route.fallback();
	});
	return send;
}

/** Goes back, as with the button or a swipe of a phone. */
export async function goBack(page: Page) {
	// Players take longer than this to go back after they close something, which the browser has to catch up with first.
	await page.evaluate(() => new Promise((done) => setTimeout(done, 200)));
	await page.goBack();
}

/** Opens the menu that phones have in place of most buttons of the header. */
export async function openMenu(page: Page) {
	const width = page.viewportSize()?.width ?? 0;
	if (width >= 768) return;
	// The header hides while the page scrolls down, and players scroll up for it. Otherwise it would come and go as the
	// test scrolls to its button, which the press can then miss.
	await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
	await page.getByRole("button", { name: "Menu", exact: true }).click();
}

/** Presses a button of the header, or of the menu on phones. */
export async function pressInHeader(page: Page, name: string) {
	await openMenu(page);
	await page.getByRole("button", { name }).click();
}

/**
 * Presses a link below a fight, once its last two charts are there. They come in after the rest of the result and push
 * the link down, so an earlier press can miss it.
 */
export async function pressBelow(page: Page, name: string) {
	await expect(
		page.getByRole("heading", { name: "Models left" }),
	).toBeVisible();
	await page.getByRole("link", { name }).click();
}

/** Shares the fight on show, and then opens the app for someone who has none yet. Returns the link. */
export async function shareFight(page: Page): Promise<string> {
	await allowCopying(page);
	await pressInHeader(page, "Share");
	return takeLink(page);
}

/** The same for the list that My lists has on show. */
export async function shareList(page: Page, myLists: Locator): Promise<string> {
	await copyListLink(page, myLists);
	return takeLink(page);
}

/** Copies the link to the list that My lists has on show. */
export async function copyListLink(page: Page, myLists: Locator) {
	await allowCopying(page);
	await myLists.getByRole("button", { name: /^Share/ }).click();
	await expect(page.getByText("Link copied")).toBeVisible();
}

/** Chrome lets pages copy once the player presses a button, but not in tests. Safari has no name for it. */
async function allowCopying(page: Page) {
	const context = page.context();
	if (context.browser()?.browserType().name() === "chromium") {
		await context.grantPermissions(["clipboard-write"]);
	}
}

/** The link that was just copied, for someone who opens the app for the first time. */
async function takeLink(page: Page): Promise<string> {
	await expect(page.getByText("Link copied")).toBeVisible();

	await page.evaluate(() => localStorage.clear());
	await openApp(page);
	const search = page.getByPlaceholder("Search units");
	await search.press("ControlOrMeta+V");
	const link = await search.inputValue();
	await search.clear();
	return link;
}

/** Opens the saved fights, which are in a menu below their button, or in the menu itself on phones. */
export async function openSavedFights(page: Page) {
	await openMenu(page);
	const button = page.getByRole("button", { name: "Saved fights" });
	if (await button.isVisible()) await button.click();
	await expect(
		page.getByRole("button", { name: /^(Save this fight|Saved)$/ }),
	).toBeVisible();
}

export function getWindow(page: Page, name: string): Locator {
	return page.getByRole("dialog", { name });
}

export async function openMyLists(page: Page): Promise<Locator> {
	await pressInHeader(page, "My lists");
	const window = getWindow(page, "My lists");
	await expect(window).toBeVisible();
	return window;
}

/** Imports lists in My lists, which stays open with the units of the last one. */
export async function importLists(
	page: Page,
	...texts: string[]
): Promise<Locator> {
	const myLists = await openMyLists(page);
	for (const text of texts) {
		await showLists(myLists);
		await myLists.getByRole("button", { name: "Import a list" }).click();
		await importList(page, text);
	}
	return myLists;
}

/** Goes back to the lists in My lists on phones, which show the units of one in their place. */
export async function showLists(myLists: Locator) {
	const back = myLists.getByRole("button", { name: "Back to my lists" });
	if (await back.isVisible()) await back.click();
}

/** Imports a list, or the one of a link, in the window for that, which is open. */
export async function importList(page: Page, text: string) {
	const importing = getWindow(page, "Import a list");
	await importing.getByRole("textbox").fill(text);
	await importing.getByRole("button", { name: "Import", exact: true }).click();
	await expect(importing).toBeHidden();
}
