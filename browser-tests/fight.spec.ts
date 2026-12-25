import {
	chooseUnit,
	expect,
	getFight,
	getFigure,
	getWindow,
	importLists,
	openApp,
	openFight,
	openSavedFights,
	pressInHeader,
	read,
	showPanel,
	test,
} from "./app";
import { NIGHT_WATCH } from "./lists";

test("two units fight, and the fight is still there the next time", async ({
	page,
}) => {
	await openApp(page);
	await expect(
		page.getByRole("heading", { name: "Who attacks?" }),
	).toBeVisible();
	await chooseUnit(page, "Space Marines", "Hellblaster Squad");
	await expect(
		page.getByRole("heading", { name: "Who does Hellblaster Squad attack?" }),
	).toBeVisible();
	await chooseUnit(page, "Orks", "Nobz");

	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
	await expect(getFigure(page, "destroyed")).toHaveText(/^\d+%$/);
	const destroyed = await read(getFigure(page, "destroyed"));

	await page.reload();
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
	await expect(getFigure(page, "destroyed")).toHaveText(destroyed);
});

test("the example is one press away, and leads to the player's own units", async ({
	page,
}) => {
	const note = page.getByText("This is an example.");
	await openApp(page);
	await page.getByRole("button", { name: "See an example" }).click();
	await expect(getFight(page)).toHaveText(
		"Hellblaster Squad vs Khorne Berzerkers",
	);
	await expect(getFigure(page, "destroyed")).toHaveText(/^\d+%$/);
	await expect(note).toBeVisible();

	// It's still the example the next time, until other units fight.
	await page.reload();
	await expect(note).toBeVisible();
	await page.getByRole("button", { name: "Pick your own units" }).click();
	await expect(
		page.getByRole("heading", { name: "Who attacks?" }),
	).toBeVisible();
	await chooseUnit(page, "Space Marines", "Hellblaster Squad");
	await chooseUnit(page, "World Eaters", "Khorne Berzerkers");
	await expect(getFigure(page, "destroyed")).toBeVisible();
	await expect(note).toBeHidden();
});

test("the sides swap, and swap back from a toast", async ({ page }) => {
	await openFight(page);
	await pressInHeader(page, "Swap sides");
	await expect(getFight(page)).toHaveText("Nobz vs Hellblaster Squad");

	await page.getByRole("button", { name: "Undo" }).click();
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
});

test("a shared link opens the same fight, and leads back to the player's own", async ({
	page,
	context,
	browserName,
}) => {
	// Chrome lets pages copy once the player presses a button, but not in tests. Safari has no name for it.
	if (browserName === "chromium") {
		await context.grantPermissions(["clipboard-write"]);
	}
	await openFight(page);
	const destroyed = await read(getFigure(page, "destroyed"));
	await pressInHeader(page, "Share");
	await expect(page.getByText("Link copied")).toBeVisible();

	// Someone who has another fight opens it.
	await page.evaluate(() => localStorage.clear());
	await openApp(page);
	const search = page.getByPlaceholder("Search units");
	await search.press("ControlOrMeta+V");
	const link = await search.inputValue();
	await search.clear();
	await chooseUnit(page, "Orks", "Boyz");
	await chooseUnit(page, "Space Marines", "Captain");
	await expect(getFight(page)).toHaveText("Boyz vs Captain");
	await page.goto(link);
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
	await expect(getFigure(page, "destroyed")).toHaveText(destroyed);

	await pressInHeader(page, "Back to your fight");
	await expect(getFight(page)).toHaveText("Boyz vs Captain");
});

test("the best attackers of an army are ranked, and one takes the attacker's place", async ({
	page,
}) => {
	await openFight(page);
	await showPanel(page, "defender");
	await page.getByRole("button", { name: "Best attackers" }).click();
	const ranking = getWindow(page, "Best attackers against Nobz");
	const units = ranking.getByRole("listitem");
	await expect(units.first()).toBeVisible();
	await units.filter({ hasText: "Redemptor Dreadnought" }).click();

	await expect(ranking).toBeHidden();
	await expect(getFight(page)).toHaveText("Redemptor Dreadnought vs Nobz");
});

test("the settings of a unit change the result", async ({ page }) => {
	await openFight(page);
	const slain = getFigure(page, "models slain on average");
	const before = Number.parseFloat(await read(slain));
	await showPanel(page, "attacker");
	await page.getByRole("button", { name: "More Hellblaster" }).click();
	await expect
		.poll(async () => Number.parseFloat(await read(slain)))
		.toBeGreaterThan(before);
});

test("a saved fight opens again after another one", async ({ page }) => {
	await openFight(page);
	await openSavedFights(page);
	await page.getByRole("button", { name: "Save this fight" }).click();
	await expect(
		page.getByRole("button", { name: "Saved", exact: true }),
	).toBeVisible();
	await page.keyboard.press("Escape");
	await pressInHeader(page, "Swap sides");
	await expect(getFight(page)).toHaveText("Nobz vs Hellblaster Squad");

	await openSavedFights(page);
	await page
		.getByRole("button", { name: /^Hellblaster Squad vs Nobz/ })
		.click();
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
});

test("Safari's players learn that it forgets what they save", async ({
	page,
	browserName,
}) => {
	const note = page.getByText("7 days");
	const isSafari = browserName === "webkit";
	await openFight(page);
	await openSavedFights(page);
	await expect(note).toBeHidden();
	await page.getByRole("button", { name: "Save this fight" }).click();
	await page.keyboard.press("Escape");
	await openSavedFights(page);
	await expect(note).toBeVisible({ visible: isSafari });
	await page.keyboard.press("Escape");

	const myLists = await importLists(page, NIGHT_WATCH);
	const back = myLists.getByRole("button", { name: "Back to my lists" });
	if (await back.isVisible()) await back.click();
	await expect(myLists.getByText("7 days")).toBeVisible({ visible: isSafari });
});

test("the links below a fight open pages that lead back to it", async ({
	page,
}) => {
	await openFight(page);
	await page.getByRole("link", { name: "How it works" }).click();
	await expect(
		page.getByRole("heading", { level: 1, name: "How it works" }),
	).toBeVisible();
	await page.getByRole("link", { name: "Cogitator", exact: true }).click();
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
});
