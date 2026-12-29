import type { Locator, Page } from "@playwright/test";
import {
	expect,
	getFight,
	getFigure,
	getWindow,
	importList,
	importLists,
	openApp,
	openMyLists,
	read,
	test,
} from "./app";
import { GREEN_TIDE, getListLink, NIGHT_WATCH } from "./lists";

/** Compares the two lists, of which the Space Marines attack. */
async function openMatchups(page: Page): Promise<Locator> {
	await openApp(page);
	const myLists = await importLists(page, GREEN_TIDE, NIGHT_WATCH);
	await myLists.getByRole("button", { name: "Against another list" }).click();
	const matchups = getWindow(page, "Matchups");
	await expect(getCard(matchups, "Nobz")).toBeVisible();
	return matchups;
}

/** Opens the window again, which shows what it did before. */
async function openAgain(page: Page): Promise<Locator> {
	const myLists = await openMyLists(page);
	const compare = myLists.getByRole("button", { name: "Against another list" });
	// Phones show the lists first.
	if (!(await compare.isVisible())) {
		await myLists.getByRole("button", { name: /^Night Watch/ }).click();
	}
	await compare.click();
	return getWindow(page, "Matchups");
}

/** The card of a unit, by its name with what tells it apart from others, if anything does. */
function getCard(matchups: Locator, name: string): Locator {
	return matchups.getByRole("listitem").filter({
		has: matchups.page().getByRole("heading", { level: 3, name, exact: true }),
	});
}

/** The row of a unit on a card, which opens its fight. */
function getRow(card: Locator, name: string): Locator {
	return card.getByRole("button", { name: new RegExp(`^${name}`) });
}

/** The button that has a unit attack a target together with others, or no longer. */
function getPick(matchups: Locator, fight: string): Locator {
	return matchups.getByRole("button", { name: `Attack together: ${fight}` });
}

/** The bar with the units that attack together. */
function getBar(matchups: Locator): Locator {
	return matchups.getByRole("region", { name: "Attack together" });
}

test("each unit of a list is compared with those of the other one", async ({
	page,
}) => {
	const matchups = await openMatchups(page);
	// The units that do the most to the Nobz.
	await expect(getCard(matchups, "Nobz").getByRole("listitem")).toHaveText([
		/^Redemptor Dreadnought/,
		/^Hellblaster Squad/,
		/^Intercessor Squad \+ Captain/,
	]);

	// The targets that the Hellblasters do the most to.
	await matchups.getByRole("button", { name: "Best targets" }).click();
	const hellblasters = getCard(matchups, "Hellblaster Squad");
	await expect(hellblasters.getByRole("listitem")).toHaveCount(3);
	await expect(getRow(hellblasters, "Nobz")).toBeVisible();

	// The other list attacks after a swap, and has the cards.
	await matchups.getByRole("button", { name: "Swap the lists" }).click();
	await expect(getCard(matchups, "Nobz")).toBeVisible();
	await expect(hellblasters).toBeHidden();
	await expect(
		matchups.getByRole("button", { name: "Attacking list: Green Tide" }),
	).toBeVisible();
});

test("a list plays against itself once the player imports it for the other side too", async ({
	page,
}) => {
	await openApp(page);
	const myLists = await importLists(page, NIGHT_WATCH);
	await myLists.getByRole("button", { name: "Against another list" }).click();
	const matchups = getWindow(page, "Matchups");
	await matchups.getByRole("button", { name: "Import a list" }).click();
	const link = new URL(await getListLink(NIGHT_WATCH), page.url());
	await importList(page, link.href);

	await expect(getCard(matchups, "Redemptor Dreadnought")).toBeVisible();
	for (const side of ["Attacking", "Defending"]) {
		await expect(
			matchups.getByRole("button", { name: `${side} list: Night Watch` }),
		).toBeVisible();
	}
	// It's still there only once.
	await page.keyboard.press("Escape");
	await openMyLists(page);
	await expect(
		myLists.getByRole("button", { name: /^Night Watch/ }),
	).toHaveCount(1);
});

test("a unit of a card opens its fight, which has the same number", async ({
	page,
}) => {
	const matchups = await openMatchups(page);
	// A Boy has one wound, so that as many models are slain as wounds are lost.
	const row = getRow(
		getCard(matchups, "Boyz · 10 models"),
		"Hellblaster Squad",
	);
	const share = Number(/\d+(?=%)/.exec(await read(row)));
	await row.click();

	await expect(matchups).toBeHidden();
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Boyz");
	const slain = getFigure(page, "models slain on average");
	await expect(slain).toHaveText(/^[\d.]+ \/ 10$/);
	// The cards play out fewer fights, so the number can be a little different.
	const difference = Number.parseFloat(await read(slain)) * 10 - share;
	expect(Math.abs(difference)).toBeLessThan(3);
});

test("units that attack together open as one fight, which has the same number", async ({
	page,
}) => {
	const matchups = await openMatchups(page);
	await getPick(matchups, "Hellblaster Squad against Nobz").click();
	await getPick(matchups, "Redemptor Dreadnought against Nobz").click();
	const bar = getBar(matchups);
	await expect(bar).toContainText("Hellblaster Squad, Redemptor Dreadnought");
	await expect(bar).toContainText("against Nobz");
	await bar.getByRole("button", { name: "Open the fight" }).click();

	await expect(matchups).toBeHidden();
	await expect(getFight(page)).toHaveText(
		"Hellblaster Squad, Redemptor Dreadnought vs Nobz",
	);
	await expect(getFigure(page, "destroyed")).toHaveText(/^\d+%$/);
	const destroyed = await read(getFigure(page, "destroyed"));

	// They're still picked, so that the player can try them with another one.
	await openAgain(page);
	await expect(bar).toContainText("Hellblaster Squad, Redemptor Dreadnought");
	await expect(
		bar.locator("dl > div").filter({ hasText: "destroyed" }).locator("dd"),
	).toHaveText(destroyed);
	await bar.getByRole("button", { name: "Clear" }).click();
	await expect(bar).toBeHidden();
});

test("as many units of a kind attack together as the list has", async ({
	page,
}) => {
	const matchups = await openMatchups(page);
	const fight = "Hellblaster Squad against Deff Dread";
	const bar = getBar(matchups);
	await getPick(matchups, fight).click();
	await expect(bar).toContainText(/^Hellblaster Squad/);
	await getPick(matchups, fight).click();
	await expect(bar).toContainText(/^2× Hellblaster Squad/);
	await getPick(matchups, `2× ${fight}`).click();
	await expect(bar).toBeHidden();

	// Units that attack another target start over.
	await getPick(matchups, fight).click();
	await getPick(matchups, "Redemptor Dreadnought against Warboss").click();
	await expect(bar).toContainText(/^Redemptor Dreadnought/);
	await expect(bar).toContainText("against Warboss");
});
