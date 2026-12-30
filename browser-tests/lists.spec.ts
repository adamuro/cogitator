import type { Locator, Page } from "@playwright/test";
import { drawQrCode } from "@/lib/qr-code";
import { SITE_TITLE } from "@/lib/site";
import { LISTS_KEY } from "@/lib/storage";
import { getListPath } from "@/lists/share";
import {
	chooseUnit,
	copyListLink,
	expect,
	getFight,
	getWindow,
	goBack,
	holdBack,
	importList,
	importLists,
	openApp,
	openFight,
	openLink,
	openMyLists,
	shareList,
	showLists,
	test,
} from "./app";
import { GREEN_TIDE, getListLink, NIGHT_WATCH } from "./lists";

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

test("a search in a list finds its units first, also with mistakes", async ({
	page,
}) => {
	await openApp(page);
	await page.getByRole("button", { name: "Import an army list" }).click();
	await importList(page, NIGHT_WATCH);
	await page.getByPlaceholder("Search units").fill("interscessors");
	await expect(page.getByRole("option")).toHaveText([
		/^Intercessor Squad \+ Captain/,
		/^Intercessor Squad/,
	]);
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

test("a list that the player has already opens when they import it, and isn't there twice", async ({
	page,
}) => {
	await openApp(page);
	const myLists = await importLists(page, GREEN_TIDE, NIGHT_WATCH);
	await renameList(myLists, "Evening Watch");
	await copyListLink(page, myLists);
	await renameList(myLists, "Day Watch");

	const importing = getWindow(page, "Import a list");
	const theirs = new URL(await getListLink(NIGHT_WATCH), page.url());
	const imports = [
		// The link that they copied, which is imported as soon as they paste it.
		() => importing.getByRole("textbox").press("ControlOrMeta+V"),
		() => importList(page, theirs.href),
		() => importList(page, NIGHT_WATCH),
	];
	const heading = myLists.getByRole("heading", { level: 3 });
	for (const importAgain of imports) {
		await showLists(myLists);
		await getLists(myLists).filter({ hasText: "Green Tide" }).click();
		await expect(heading).toHaveText("Green Tide");
		await showLists(myLists);
		await myLists.getByRole("button", { name: "Import a list" }).click();
		await importAgain();
		await expect(importing).toBeHidden();
		await expect(heading).toHaveText("Day Watch");
		await expect(getUnits(myLists)).toHaveCount(4);
		await showLists(myLists);
		await expect(getLists(myLists)).toHaveText([/^Day Watch/, /^Green Tide/]);
	}
});

test("the units to choose from open a list that's there already too", async ({
	page,
}) => {
	await openApp(page);
	await importLists(page, NIGHT_WATCH);
	await openApp(page);
	await page.getByRole("button", { name: "Import an army list" }).click();
	const link = new URL(await getListLink(NIGHT_WATCH), page.url());
	await importList(page, link.href);
	await page
		.getByRole("button", { name: "Night Watch, back to all armies" })
		.click();
	await expect(page.getByRole("option", { name: /^Night Watch/ })).toHaveCount(
		1,
	);
});

test("lists can be imported after the connection is gone", async ({ page }) => {
	await openApp(page);
	// The service worker then has what the app asks for, in place of which the tests answer.
	await page.evaluate(() => window.dispatchEvent(new Event("offline")));
	const myLists = await importLists(page, NIGHT_WATCH, GREEN_TIDE);
	await expect(
		myLists.getByRole("heading", { name: "Green Tide" }),
	).toBeVisible();
	await expect(getUnits(myLists)).toHaveCount(5);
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

/** The lists to choose from. */
function getLists(myLists: Locator): Locator {
	return myLists.getByRole("button", { name: /\d units · / });
}

/** The cards of the units of the list that's on show. */
function getUnits(myLists: Locator): Locator {
	const attack = myLists.page().getByRole("button", { name: /^Attack with/ });
	return myLists.getByRole("listitem").filter({ has: attack });
}

/** The button that keeps the list of a link. */
function getAdd(myLists: Locator): Locator {
	return myLists.getByRole("button", { name: "Add to my lists" });
}

/** Gives the list whose units are on show another name. */
async function renameList(myLists: Locator, name: string) {
	await myLists.getByRole("button", { name: /^Rename/ }).click();
	await myLists.getByRole("textbox", { name: "Name" }).fill(name);
	await myLists.getByRole("button", { name: "Keep this name" }).click();
}

/** The page as a new tab has it, which only knows what the browser keeps. */
async function openNewTab(page: Page) {
	await page.evaluate(() => sessionStorage.clear());
	await openApp(page);
}

test("a list is shared with a link, which has all of its units", async ({
	page,
}) => {
	await openApp(page);
	const myLists = await importLists(page, NIGHT_WATCH);
	const units = getUnits(myLists);
	await expect(units).toHaveCount(4);
	const shared = await units.allTextContents();
	const link = await shareList(page, myLists);
	expect(new URL(link).pathname).toMatch(/^\/list\//);

	await openLink(page, link);
	await expect(
		myLists.getByRole("heading", { name: "Night Watch" }),
	).toBeVisible();
	await expect(
		myLists.getByText("Space Marines · Gladius Task Force · 4 units"),
	).toBeVisible();
	await expect(units).toHaveText(shared);

	// The page is named after the list for as long as its window is open.
	await expect(page).toHaveTitle("Night Watch – Cogitator");
	await myLists.getByRole("button", { name: "Close" }).click();
	await expect(page.getByText("Who attacks?")).toBeVisible();
	await expect(page).toHaveTitle(SITE_TITLE);

	// It doesn't open again once the player comes back from another page.
	await page
		.locator("footer")
		.getByRole("link", { name: "How it works" })
		.click();
	await expect(
		page.getByRole("heading", { name: "How it works" }),
	).toBeVisible();
	await goBack(page);
	await expect(page.getByRole("option", { name: /^Night/ })).toBeVisible();
	await expect(myLists).toBeHidden();
	await expect(page).toHaveTitle(SITE_TITLE);
});

test("the list of a link is gone with its tab, unless the player adds it", async ({
	page,
}) => {
	const link = await getListLink(NIGHT_WATCH);
	const listed = page.getByRole("option", { name: /^Night Watch/ });
	await openLink(page, link);
	await page.reload();
	await expect(listed).toContainText("From a link");
	await openNewTab(page);
	await expect(listed).toBeHidden();

	await openLink(page, link);
	const myLists = getWindow(page, "My lists");
	await getAdd(myLists).click();
	await expect(getAdd(myLists)).toBeHidden();
	await expect(getUnits(myLists)).toHaveCount(4);
	await openNewTab(page);
	await expect(listed).toBeVisible();
	await expect(listed).not.toContainText("From a link");

	// The same link then opens the list that the player has, whatever they call it.
	await openLink(page, link);
	await expect(getUnits(myLists)).toHaveCount(4);
	await expect(getAdd(myLists)).toBeHidden();
	await renameList(myLists, "Day Watch");
	await openLink(page, link);
	await expect(
		myLists.getByRole("heading", { name: "Day Watch" }),
	).toBeVisible();
	await expect(getUnits(myLists)).toHaveCount(4);
	await expect(getAdd(myLists)).toBeHidden();
});

test("the list of a link gives way to the player's own one, which can load after it", async ({
	page,
	context,
}) => {
	await openApp(page);
	const myLists = await importLists(page, NIGHT_WATCH);
	const own = await page.evaluate(
		(key) => localStorage.getItem(key) ?? "",
		LISTS_KEY,
	);
	await openLink(page, await shareList(page, myLists));
	const heading = myLists.getByRole("heading", { level: 3 });
	await expect(heading).toHaveText("Night Watch");
	await expect(getAdd(myLists)).toBeVisible();

	// From another tab, in place of the account, which the tests don't have.
	const tab = await context.newPage();
	await tab.goto("/robots.txt");
	await tab.evaluate(([key, lists]) => localStorage.setItem(key, lists), [
		LISTS_KEY,
		own.replace("Night Watch", "Day Watch"),
	] as const);
	await expect(heading).toHaveText("Day Watch");
	await expect(getAdd(myLists)).toBeHidden();
	await showLists(myLists);
	await expect(getLists(myLists)).toHaveText([/^Day Watch/]);
});

test("the list of a link can be renamed and deleted, without keeping it", async ({
	page,
}) => {
	await openLink(page, await getListLink(NIGHT_WATCH));
	const myLists = getWindow(page, "My lists");
	const heading = myLists.getByRole("heading", { name: "Day Watch" });
	await renameList(myLists, "Day Watch");
	await expect(heading).toBeVisible();

	await myLists.getByRole("button", { name: "Delete Day Watch" }).click();
	await expect(heading).toBeHidden();
	await page.getByRole("button", { name: "Undo" }).click();
	await myLists.getByRole("button", { name: /^Day Watch/ }).click();
	await expect(getAdd(myLists)).toBeVisible();
	await openNewTab(page);
	await expect(page.getByRole("option", { name: /Watch/ })).toBeHidden();
});

test("the list of a link goes straight into Matchups and the player's own fight", async ({
	page,
}) => {
	await openFight(page);
	await openLink(page, await getListLink(GREEN_TIDE));
	const myLists = getWindow(page, "My lists");
	await myLists.getByRole("button", { name: "Against another list" }).click();
	const matchups = getWindow(page, "Matchups");
	await matchups.getByRole("button", { name: "Import a list" }).click();
	// A link is as good as the list itself there, and what comes in that way is the player's own.
	const link = new URL(await getListLink(NIGHT_WATCH), page.url());
	await importList(page, link.href);
	for (const unit of ["Redemptor Dreadnought", "Intercessor Squad + Captain"]) {
		await expect(
			matchups.getByRole("heading", { level: 3, name: unit }),
		).toBeVisible();
	}

	await page.keyboard.press("Escape");
	await expect(matchups).toBeHidden();
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
	await openMyLists(page);
	await expect(
		myLists.getByRole("button", { name: /^Green Tide.*From a link$/ }),
	).toBeVisible();
	await myLists.getByRole("button", { name: /^Night Watch/ }).click();
	await expect(getAdd(myLists)).toBeHidden();
	await myLists.getByRole("button", { name: "Defend with Redemptor" }).click();
	await expect(getFight(page)).toHaveText(
		"Hellblaster Squad vs Redemptor Dreadnought",
	);
});

test("a link to a list says that it's loading, from the first moment until it's there", async ({
	page,
}) => {
	const loading = page.getByText("Loading the list…");
	const sendScripts = await holdBack(page, "**/_next/static/chunks/*.js");
	const sendUnits = await holdBack(page, "/units.json");
	const units = page.waitForRequest("/units.json");
	await page.goto(await getListLink(NIGHT_WATCH), { waitUntil: "commit" });
	await expect(loading).toBeVisible();
	await expect(page.getByText("Who attacks?")).toBeHidden();
	// The units are on their way before the app can ask for them.
	await units;

	sendScripts();
	sendUnits();
	await expect(getUnits(getWindow(page, "My lists"))).toHaveCount(4);
	await expect(loading).toBeHidden();
});

test("a broken link to a list says so, and leaves the player's own fight", async ({
	page,
}) => {
	const link = await getListLink(NIGHT_WATCH);
	const message = "The list in this link couldn't be opened.";
	await openFight(page);
	await openLink(page, link.slice(0, -1));
	await expect(page.getByText(message)).toBeVisible();
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
	await expect(page).toHaveTitle(SITE_TITLE);

	// So does the window that imports lists.
	const myLists = await openMyLists(page);
	await myLists.getByRole("button", { name: "Import a list" }).click();
	const importing = getWindow(page, "Import a list");
	const pasted = new URL(getListPath("anything"), page.url());
	await importing.getByRole("textbox").fill(pasted.href);
	await importing.getByRole("button", { name: "Import", exact: true }).click();
	await expect(importing.getByRole("alert")).toHaveText(message);
});

test("the server says what a shared list has, and keeps its page", async ({
	page,
	request,
}) => {
	const link = await getListLink(NIGHT_WATCH);
	await page.goto(link, { waitUntil: "commit" });
	for (const name of ["description", "og:description"]) {
		await expect(
			page.locator(`meta[name="${name}"], meta[property="${name}"]`),
		).toHaveAttribute(
			"content",
			"Space Marines · Gladius Task Force · 4 units: Intercessor Squad + Captain, 2× Hellblaster Squad, Redemptor Dreadnought",
		);
	}
	await expect
		.poll(async () => (await request.get(link)).headers()["x-nextjs-cache"])
		.toBe("HIT");
});

test("a list has its link as a QR code, for the phone of the opponent", async ({
	page,
}) => {
	const link = await getListLink(NIGHT_WATCH);
	await openLink(page, link);
	const myLists = getWindow(page, "My lists");
	await myLists.getByRole("button", { name: "QR code of Night Watch" }).click();
	const code = page.getByRole("img", { name: "Link to Night Watch" });
	await expect(code).toBeVisible();
	const { path } = drawQrCode(new URL(link, page.url()).href);
	await expect(code.locator("path")).toHaveAttribute("d", path);

	// Going back leads to the list again, and the list is in the same place.
	await goBack(page);
	await expect(code).toBeHidden();
	await expect(getUnits(myLists)).toHaveCount(4);
	await expect(
		myLists.getByRole("button", { name: "QR code of Night Watch" }),
	).toBeFocused();
});

test("touch screens share a list with the menu of the device", async ({
	page,
	isMobile,
}) => {
	test.skip(!isMobile, "Computers copy the link instead.");
	await page.addInitScript(() => {
		const share = async (shared: ShareData) => {
			document.body.dataset.shared = JSON.stringify(shared);
		};
		Object.defineProperty(navigator, "share", { value: share });
	});
	await openLink(page, await getListLink(NIGHT_WATCH));
	await page.getByRole("button", { name: "Share Night Watch" }).click();
	const url = new URL(await getListLink(NIGHT_WATCH), page.url()).href;
	await expect(page.locator("body")).toHaveAttribute(
		"data-shared",
		JSON.stringify({ title: "Night Watch", url }),
	);
});
