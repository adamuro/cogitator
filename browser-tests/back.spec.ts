import type { Locator, Page } from "@playwright/test";
import {
	expect,
	getFight,
	getFigure,
	getWindow,
	goBack,
	importLists,
	openApp,
	openFight,
	openLink,
	openMenu,
	openMyLists,
	openSavedFights,
	pressBelow,
	read,
	shareFight,
	showPanel,
	test,
} from "./app";
import { GREEN_TIDE, getListLink, NIGHT_WATCH } from "./lists";

const FIGHT = "Hellblaster Squad vs Nobz";

/** A unit or an army in the choice of a unit. */
function getOption(page: Page, name: string | RegExp): Locator {
	return page.getByRole("option", { name });
}

/** The cross next to the search, which shows the fight again that the player went back from. */
function getClose(page: Page): Locator {
	return page.getByRole("main").getByRole("button", { name: "Close" });
}

/** The question that a page asks, such as who attacks. */
function getQuestion(page: Page, name: string | RegExp): Locator {
	return page.getByRole("heading", { name });
}

/** What the page says while the player chooses the first unit. */
const FIRST = "Who attacks?";
const SECOND = "Who does Hellblaster Squad attack?";

test("going back leads through the choice of both units, and forward to the fight again", async ({
	page,
}) => {
	await openFight(page);

	await goBack(page);
	await expect(getQuestion(page, SECOND)).toBeVisible();
	await expect(getOption(page, "Nobz (selected)")).toBeVisible();
	await goBack(page);
	await expect(getOption(page, "Space Marines")).toBeVisible();
	await expect(getQuestion(page, SECOND)).toBeVisible();

	await goBack(page);
	await expect(getQuestion(page, FIRST)).toBeVisible();
	await expect(getOption(page, "Hellblaster Squad (selected)")).toBeVisible();
	await goBack(page);
	await expect(getOption(page, "Orks")).toBeVisible();
	await expect(getQuestion(page, FIRST)).toBeVisible();

	for (let step = 0; step < 4; step++) await page.goForward();
	await expect(getFight(page)).toHaveText(FIGHT);
	await expect(getFigure(page, "destroyed")).toHaveText(/^\d+%$/);
});

test("a fight is still set up the same after going back from it", async ({
	page,
}) => {
	await openFight(page);
	const slain = getFigure(page, "models slain on average");
	const before = await read(slain);
	await showPanel(page, "attacker");
	await page.getByRole("button", { name: "More Hellblaster" }).click();
	await expect(slain).not.toHaveText(before);
	const changed = await read(slain);

	// The unit that's chosen already stays the way that it is.
	await goBack(page);
	await getOption(page, "Nobz (selected)").click();
	await expect(slain).toHaveText(changed);

	// So does the whole fight if the player closes the choice of another unit.
	await goBack(page);
	await goBack(page);
	await goBack(page);
	await expect(getQuestion(page, FIRST)).toBeVisible();
	await getClose(page).click();
	await expect(getFight(page)).toHaveText(FIGHT);
	await expect(slain).toHaveText(changed);
});

test("another unit takes the place of a fight, which comes back from a toast", async ({
	page,
}) => {
	await openFight(page);
	await goBack(page);
	await getOption(page, "Boyz").click();
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Boyz");
	await page.getByRole("button", { name: "Undo" }).click();
	await expect(getOption(page, "Nobz (selected)")).toBeVisible();
	await getClose(page).click();
	await expect(getFight(page)).toHaveText(FIGHT);

	// The first unit can change as well, and the way back is as long as before.
	await goBack(page);
	await page.getByRole("button", { name: "Change the attacker" }).click();
	await expect(getQuestion(page, FIRST)).toBeVisible();
	await getOption(page, "Captain").click();
	await expect(getQuestion(page, "Who does Captain attack?")).toBeVisible();
	await goBack(page);
	await expect(getOption(page, "Captain (selected)")).toBeVisible();
	await goBack(page);
	await expect(getOption(page, "Orks")).toBeVisible();
});

test("going back from a search clears it", async ({ page }) => {
	await openApp(page);
	const search = page.getByPlaceholder("Search units");
	await search.pressSequentially("boy");
	await expect(getOption(page, "Boyz")).toBeVisible();
	await goBack(page);
	await expect(search).toHaveValue("");
	await expect(getOption(page, "Space Marines")).toBeVisible();

	// Deleting the letters leads back too, so that there's nothing left to go back from.
	await getOption(page, "Orks").click();
	await search.pressSequentially("no");
	await expect(getOption(page, "Boyz")).toBeHidden();
	await search.press("Backspace");
	await search.press("Backspace");
	await expect(getOption(page, "Boyz")).toBeVisible();
	await goBack(page);
	await expect(getOption(page, "Space Marines")).toBeVisible();
});

test("the page is as far down as it was when the player left it", async ({
	page,
}) => {
	await page.setViewportSize({ width: 390, height: 400 });
	await openApp(page);
	const getTop = () => page.evaluate(() => Math.round(window.scrollY));
	const orks = getOption(page, "Orks");
	await orks.scrollIntoViewIfNeeded();
	const top = await getTop();
	expect(top).toBeGreaterThan(100);
	await orks.click();
	await expect(getOption(page, "Nobz")).toBeVisible();
	await getOption(page, "Nobz").click();
	await expect(getQuestion(page, "Who does Nobz attack?")).toBeInViewport();
	expect(await getTop()).toBe(0);

	await goBack(page);
	await expect(getOption(page, "Nobz (selected)")).toBeInViewport();
	await goBack(page);
	await expect(orks).toBeInViewport();
	expect(Math.abs((await getTop()) - top)).toBeLessThan(2);
});

test("the page stays where it is as a menu closes, however far the player scrolled", async ({
	page,
}) => {
	await openFight(page);
	await showPanel(page, "attacker");
	const attach = page.getByRole("button", { name: "Attach a character" });
	const scroll = async () => {
		await attach.first().click();
		await expect(getOption(page, "Captain")).toBeVisible();
		await page.evaluate(() => window.scrollBy({ top: 60 }));
		return page.evaluate(() => window.scrollY);
	};
	const getTop = () => page.evaluate(() => window.scrollY);

	const top = await scroll();
	expect(top).toBeGreaterThan(0);
	await goBack(page);
	await expect(getOption(page, "Captain")).toBeHidden();
	expect(await getTop()).toBe(top);

	// It's the same if it closes in the app, which leads the browser back too.
	const lower = await scroll();
	expect(lower).toBeGreaterThan(top);
	await page.keyboard.press("Escape");
	await expect(getOption(page, "Captain")).toBeHidden();
	await expect
		.poll(() => page.evaluate(() => history.state?.cogitator?.open))
		.toBe(0);
	expect(await getTop()).toBe(lower);
});

test("a window that has just closed opens again with the next press", async ({
	page,
	isMobile,
}) => {
	await openFight(page);
	const name = isMobile ? "Menu" : "My lists";
	const window = getWindow(page, name);
	const button = page.getByRole("button", { name, exact: true });
	const element = await button.elementHandle();
	const box = await button.boundingBox();
	if (!element || !box) throw new Error("The button isn't there.");
	const place = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

	for (let time = 0; time < 3; time++) {
		// The press comes as soon as the last window no longer covers the button, even if there's still something of it.
		await page.waitForFunction(
			({ element, x, y }) => element.contains(document.elementFromPoint(x, y)),
			{ element, ...place },
		);
		await page.mouse.click(place.x, place.y);
		// This waits until the window has stopped moving, so it fails if the window closes again by itself.
		await window.getByRole("button", { name: /^Close/ }).click();
	}
	await expect(window).toBeHidden();
});

test.describe("going back closes", () => {
	/** Opens something by a button, which may be in the settings of a unit. */
	const press = async (page: Page, name: string) => {
		await showPanel(page, "attacker");
		await showPanel(page, "defender");
		await page.getByRole("button", { name }).first().click();
	};

	/** What opens over a fight, with what's in it. */
	const WINDOWS: Record<string, (page: Page) => Promise<Locator>> = {
		"the choice of a unit": async (page) => {
			await press(page, "Hellblaster Squad");
			return getWindow(page, "Choose the attacker");
		},
		"a full profile": async (page) => {
			await press(page, "Full profile of Hellblaster Squad");
			return getWindow(page, "Hellblaster Squad");
		},
		"the best attackers": async (page) => {
			await press(page, "Best attackers");
			return getWindow(page, "Best attackers against Nobz");
		},
		"a menu of the settings": async (page) => {
			await press(page, "Attach a character");
			return page.getByRole("dialog");
		},
	};
	for (const [name, open] of Object.entries(WINDOWS)) {
		test(name, async ({ page }) => {
			await openFight(page);
			const window = await open(page);
			await expect(window).toBeVisible();
			await goBack(page);
			await expect(window).toBeHidden();
			await expect(getFight(page)).toHaveText(FIGHT);

			// Closing it in the app leaves nothing to go back from.
			await open(page);
			await expect(window).toBeVisible();
			await page.keyboard.press("Escape");
			await expect(window).toBeHidden();
			await goBack(page);
			await expect(getQuestion(page, SECOND)).toBeVisible();
		});
	}

	test("the stratagems of a detachment, and then their menu", async ({
		page,
	}) => {
		await openFight(page);
		await press(page, "Use a stratagem");
		const detachment = getOption(page, "Gladius Task Force");
		await detachment.click();
		const stratagem = getOption(page, "Storm of Fire");
		await expect(stratagem).toBeVisible();
		await goBack(page);
		await expect(detachment).toBeVisible();
		await goBack(page);
		await expect(detachment).toBeHidden();

		// While the unit uses one, the menu opens where it is, so that going back closes it at once.
		await press(page, "Use a stratagem");
		await detachment.click();
		await stratagem.click();
		await expect(stratagem).toBeHidden();
		await press(page, "Storm of Fire");
		await expect(stratagem).toBeVisible();
		await goBack(page);
		await expect(stratagem).toBeHidden();
		await expect(getFight(page)).toHaveText(FIGHT);
	});

	test("a list, my lists and the menu of phones, one after the other", async ({
		page,
		isMobile,
	}) => {
		await openFight(page);
		const myLists = await importLists(page, NIGHT_WATCH, GREEN_TIDE);
		const attack = myLists.getByRole("button", { name: "Attack with Nobz" });
		await expect(attack).toBeVisible();
		if (isMobile) {
			await goBack(page);
			await expect(attack).toBeHidden();
			await expect(
				myLists.getByRole("button", { name: /^Night Watch/ }),
			).toBeVisible();
		}
		await goBack(page);
		await expect(myLists).toBeHidden();
		const menu = getWindow(page, "Menu");
		if (isMobile) {
			await expect(menu).toBeVisible();
			await goBack(page);
		}
		await expect(menu).toBeHidden();
		await expect(getFight(page)).toHaveText(FIGHT);
	});

	test("the list of a link, and my lists on phones", async ({
		page,
		isMobile,
	}) => {
		await openLink(page, await getListLink(NIGHT_WATCH));
		const myLists = getWindow(page, "My lists");
		const add = myLists.getByRole("button", { name: "Add to my lists" });
		await expect(add).toBeVisible();
		if (isMobile) {
			await goBack(page);
			await expect(add).toBeHidden();
			await expect(
				myLists.getByRole("button", { name: /^Night Watch/ }),
			).toBeVisible();
		}
		await goBack(page);
		await expect(myLists).toBeHidden();
		await expect(getQuestion(page, FIRST)).toBeVisible();
		await expect(getOption(page, /^Night Watch/)).toBeVisible();
	});

	test("the import of a list", async ({ page }) => {
		await openApp(page);
		const myLists = await openMyLists(page);
		await myLists.getByRole("button", { name: "Import a list" }).click();
		const importing = getWindow(page, "Import a list");
		await expect(importing).toBeVisible();
		await goBack(page);
		await expect(importing).toBeHidden();
		await expect(myLists).toBeVisible();
	});

	test("the saved fights, or the menu that phones have them in", async ({
		page,
		isMobile,
	}) => {
		await openFight(page);
		await openSavedFights(page);
		await goBack(page);
		await expect(
			page.getByRole("button", { name: "Save this fight" }),
		).toBeHidden();
		if (isMobile) await expect(getWindow(page, "Menu")).toBeHidden();
		await expect(getFight(page)).toHaveText(FIGHT);
	});
});

test("going back while a list is renamed keeps its old name", async ({
	page,
}) => {
	await openApp(page);
	const myLists = await importLists(page, NIGHT_WATCH);
	await myLists.getByRole("button", { name: /^Rename/ }).click();
	const name = myLists.getByRole("textbox", { name: "Name" });
	await name.fill("Day Watch");
	await goBack(page);
	await expect(name).toBeHidden();
	await expect(
		myLists.getByRole("heading", { name: "Night Watch" }),
	).toBeVisible();
});

test("going back in the choice of another unit leads through its armies", async ({
	page,
}) => {
	await openFight(page);
	await showPanel(page, "attacker");
	await page.getByRole("button", { name: "Hellblaster Squad" }).first().click();
	const picker = getWindow(page, "Choose the attacker");
	await picker.getByRole("button", { name: "back to all armies" }).click();
	await picker.getByRole("option", { name: "World Eaters" }).click();
	await expect(
		picker.getByRole("option", { name: "Khorne Berzerkers" }),
	).toBeVisible();
	await goBack(page);
	await expect(picker.getByRole("option", { name: "Orks" })).toBeVisible();
	await goBack(page);
	await expect(picker).toBeHidden();
	await expect(getFight(page)).toHaveText(FIGHT);
});

test("a fight from Matchups leads back to them, for the next one", async ({
	page,
}) => {
	await openApp(page);
	const myLists = await importLists(page, GREEN_TIDE, NIGHT_WATCH);
	await myLists.getByRole("button", { name: "Against another list" }).click();
	const matchups = getWindow(page, "Matchups");
	const getRow = (name: string) =>
		matchups
			.getByRole("listitem")
			.filter({
				has: page.getByRole("heading", { level: 3, name: "Nobz", exact: true }),
			})
			.getByRole("button", { name: new RegExp(`^${name}`) });

	await getRow("Hellblaster Squad").click();
	await expect(matchups).toBeHidden();
	await expect(getFight(page)).toHaveText(FIGHT);
	await goBack(page);
	await expect(matchups).toBeVisible();
	await getRow("Redemptor Dreadnought").click();
	await expect(getFight(page)).toHaveText("Redemptor Dreadnought vs Nobz");

	await goBack(page);
	await expect(matchups).toBeVisible();
	await goBack(page);
	await expect(matchups).toBeHidden();
	await expect(getQuestion(page, FIRST)).toBeVisible();
});

test("a ranked attacker leads back to the ranking", async ({ page }) => {
	await openFight(page);
	await showPanel(page, "defender");
	await page.getByRole("button", { name: "Best attackers" }).click();
	const ranking = getWindow(page, "Best attackers against Nobz");
	const units = ranking.getByRole("listitem");
	await units.filter({ hasText: "Redemptor Dreadnought" }).click();
	await expect(getFight(page)).toHaveText("Redemptor Dreadnought vs Nobz");
	await goBack(page);
	await expect(ranking).toBeVisible();
	await units.filter({ hasText: "Captain" }).first().click();
	await expect(getFight(page)).toHaveText(/Captain.* vs Nobz$/);

	// Taking it back closes the ranking for good.
	await page.getByRole("button", { name: "Undo" }).click();
	await expect(getFight(page)).toHaveText("Redemptor Dreadnought vs Nobz");
	await goBack(page);
	await expect(ranking).toBeHidden();
	await expect(getQuestion(page, /attack\?$/)).toBeVisible();
});

test("the ranking is still there after another page, even if its panel is folded", async ({
	page,
}) => {
	await openFight(page);
	await showPanel(page, "defender");
	await page.getByRole("button", { name: "Best attackers" }).click();
	const ranking = getWindow(page, "Best attackers against Nobz");
	const units = ranking.getByRole("listitem");
	await units.filter({ hasText: "Redemptor Dreadnought" }).click();
	await expect(getFight(page)).toHaveText("Redemptor Dreadnought vs Nobz");
	await page.getByRole("button", { name: "Hide the defender" }).click();
	// The result of its two weapons has one more chart than the one before, which moves what's below it too.
	await expect(
		page.getByRole("heading", { name: "Damage by weapon" }),
	).toBeVisible();

	await pressBelow(page, "How it works");
	await expect(getQuestion(page, "How it works")).toBeVisible();
	await goBack(page);
	await expect(getFight(page)).toHaveText("Redemptor Dreadnought vs Nobz");
	await goBack(page);
	await expect(units.first()).toBeVisible();
});

test("a fight from a link has nothing to go back from but what the player opens", async ({
	page,
}) => {
	await openFight(page);
	await openLink(page, await shareFight(page));
	await expect(getFight(page)).toHaveText(FIGHT);
	await page.evaluate(() => Object.assign(window, { isSamePage: true }));
	const isSamePage = () => page.evaluate(() => "isSamePage" in window);

	await showPanel(page, "attacker");
	await page
		.getByRole("button", { name: "Attach a character" })
		.first()
		.click();
	await expect(getOption(page, "Captain")).toBeVisible();
	await goBack(page);
	await expect(getOption(page, "Captain")).toBeHidden();
	await expect(getFight(page)).toHaveText(FIGHT);
	expect(await isSamePage()).toBe(true);

	// From the fight itself, they go back to where the link was.
	await goBack(page);
	expect(await isSamePage()).toBe(false);
});

test("the steps are still there after another page, but not after a reload", async ({
	page,
}) => {
	await openFight(page);
	await pressBelow(page, "How it works");
	await expect(getQuestion(page, "How it works")).toBeVisible();
	await goBack(page);
	await expect(getFight(page)).toHaveText(FIGHT);
	await goBack(page);
	await expect(getQuestion(page, SECOND)).toBeVisible();
	await expect(getOption(page, "Nobz (selected)")).toBeVisible();

	// The fight is what the player set up last, and there are no steps left that lead nowhere.
	await openMenu(page);
	await page.reload();
	await expect(getFight(page)).toHaveText(FIGHT);
	await expect
		.poll(() => page.evaluate(() => history.state?.cogitator))
		.toEqual({ page: 0, open: 0 });
	await page.goForward();
	await expect(getFight(page)).toHaveText(FIGHT);
});
