import {
	test as base,
	expect,
	type Locator,
	type Page,
} from "@playwright/test";
import type { Side } from "@/battle/types";
import { CATALOGUE, DETAILS } from "./catalogue";

/**
 * A test in a browser, which has the units of the tests in place of the real ones. It fails if there's an error in the
 * console, even if everything on the page looks right.
 */
export const test = base.extend({
	page: async ({ page }, use) => {
		const errors: string[] = [];
		page.on("pageerror", ({ message }) => errors.push(message));
		page.on("console", (message) => {
			if (message.type() === "error") errors.push(message.text());
		});
		await page.route("/units.json", (route) =>
			route.fulfill({ json: CATALOGUE }),
		);
		await page.route("/details.json", (route) =>
			route.fulfill({ json: DETAILS }),
		);
		await use(page);
		expect(errors, "errors in the console").toEqual([]);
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

/** Opens the menu that phones have in place of most buttons of the header. */
export async function openMenu(page: Page) {
	const width = page.viewportSize()?.width ?? 0;
	if (width >= 768) return;
	await page.getByRole("button", { name: "Menu", exact: true }).click();
}

/** Presses a button of the header, or of the menu on phones. */
export async function pressInHeader(page: Page, name: string) {
	await openMenu(page);
	await page.getByRole("button", { name }).click();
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
	const importing = getWindow(page, "Import a list");
	for (const text of texts) {
		// Phones show the units of a list in place of the lists.
		const back = myLists.getByRole("button", { name: "Back to my lists" });
		if (await back.isVisible()) await back.click();
		await myLists.getByRole("button", { name: "Import a list" }).click();
		await importing.getByRole("textbox").fill(text);
		await importing
			.getByRole("button", { name: "Import", exact: true })
			.click();
		await expect(importing).toBeHidden();
	}
	return myLists;
}
