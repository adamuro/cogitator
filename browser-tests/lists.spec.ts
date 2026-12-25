import {
	chooseUnit,
	expect,
	getFight,
	getWindow,
	importLists,
	openApp,
	openMyLists,
	test,
} from "./app";
import { GREEN_TIDE, NIGHT_WATCH } from "./lists";

test("an imported list has its units, which can attack and defend", async ({
	page,
}) => {
	await openApp(page);
	const myLists = await importLists(page, NIGHT_WATCH, GREEN_TIDE);
	await expect(
		myLists.getByRole("heading", { name: "Green Tide" }),
	).toBeVisible();
	await expect(myLists.getByText("Orks · War Horde · 5 units")).toBeVisible();
	await expect(myLists.getByText("Not found")).toBeHidden();
	await myLists.getByRole("button", { name: "Attack with Nobz" }).click();
	await expect(myLists).toBeHidden();

	// The other list opens from the units too, next to the armies.
	await page.getByRole("option", { name: "Night Watch" }).click();
	await page
		.getByRole("option", { name: "Intercessor Squad + Captain" })
		.click();
	await expect(getFight(page)).toHaveText(
		"Nobz vs Intercessor Squad + Captain",
	);
});

test("a list opens from a file, which phones let the player choose freely", async ({
	page,
	isMobile,
}) => {
	await openApp(page);
	const myLists = await openMyLists(page);
	await myLists.getByRole("button", { name: "Import a list" }).click();
	const choosing = page.waitForEvent("filechooser");
	await page.getByRole("button", { name: "Choose a file" }).click();
	const chooser = await choosing;
	// iPhones don't know the types of rosters, and would only offer the other ones.
	expect(await chooser.element().getAttribute("accept")).toBe(
		isMobile ? null : ".ros,.rosz,.json,.txt",
	);
	await chooser.setFiles({
		name: "Night Watch.txt",
		mimeType: "text/plain",
		buffer: Buffer.from(NIGHT_WATCH),
	});
	await expect(
		myLists.getByRole("heading", { name: "Night Watch" }),
	).toBeVisible();
});

test("a list keeps its new name, unless the player cancels", async ({
	page,
}) => {
	await openApp(page);
	const myLists = await importLists(page, NIGHT_WATCH);
	const name = myLists.getByRole("textbox", { name: "Name" });
	const rename = myLists.getByRole("button", { name: /^Rename/ });

	// The cross next to the name takes back the name, rather than closing the window.
	await rename.click();
	await name.fill("Day Watch");
	await myLists.getByRole("button", { name: "Keep the old name" }).click();
	await expect(name).toBeHidden();
	await expect(
		myLists.getByRole("heading", { name: "Night Watch" }),
	).toBeVisible();

	await rename.click();
	await name.fill("Day Watch");
	await myLists.getByRole("button", { name: "Keep this name" }).click();
	await expect(
		myLists.getByRole("heading", { name: "Day Watch" }),
	).toBeVisible();

	await page.reload();
	await openMyLists(page);
	await expect(
		myLists.getByRole("button", { name: /^Day Watch/ }),
	).toBeVisible();
});

test("a deleted list comes back from the toast", async ({ page }) => {
	await openApp(page);
	const myLists = await importLists(page, NIGHT_WATCH);
	await myLists.getByRole("button", { name: "Delete Night Watch" }).click();
	// It's there for each of the two columns, one of which phones hide.
	await expect(
		myLists.getByText("No lists yet").filter({ visible: true }),
	).toBeVisible();

	await page.getByRole("button", { name: "Undo" }).click();
	await expect(
		myLists.getByRole("button", { name: /^Night Watch/ }),
	).toBeVisible();
});

test("a text that isn't a list says so", async ({ page }) => {
	await openApp(page);
	const myLists = await openMyLists(page);
	await myLists.getByRole("button", { name: "Import a list" }).click();
	const importing = getWindow(page, "Import a list");
	await importing.getByRole("textbox").fill("Waaagh!");
	await importing.getByRole("button", { name: "Import", exact: true }).click();
	await expect(importing.getByRole("alert")).toBeVisible();
});

test("the units of a list are ranked against the defender", async ({
	page,
}) => {
	await openApp(page);
	await chooseUnit(page, "Orks", "Boyz");
	await chooseUnit(page, "Orks", "Nobz");
	const myLists = await importLists(page, NIGHT_WATCH);
	await myLists.getByRole("button", { name: "Best against Nobz" }).click();

	const ranking = getWindow(page, "Best attackers against Nobz");
	await expect(ranking.getByRole("listitem")).toHaveCount(3);
	await ranking.getByRole("listitem").first().click();
	await expect(getFight(page)).toHaveText(/ vs Nobz$/);
});
