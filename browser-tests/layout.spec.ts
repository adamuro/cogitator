import type { Locator, Page } from "@playwright/test";
import {
	breakFight,
	chooseUnit,
	expect,
	getFight,
	getWindow,
	importLists,
	openApp,
	openFight,
	openMyLists,
	openSavedFights,
	showPanel,
	test,
} from "./app";
import { findProblems } from "./layout";
import { GREEN_TIDE, NIGHT_WATCH } from "./lists";

const PHONES = [
	{ width: 320, height: 568 },
	{ width: 360, height: 640 },
	{ width: 412, height: 839 },
	// Held sideways.
	{ width: 844, height: 390 },
];

const COMPUTERS = [
	{ width: 768, height: 1024 },
	{ width: 1024, height: 768 },
	{ width: 1280, height: 720 },
	{ width: 1920, height: 1080 },
];

/** A list whose name has to be cut short or takes several lines, with more units than a window has room for. */
const LONG_LIST = GREEN_TIDE.replace(
	"Green Tide",
	"The green tide of the Broken Moon, second version for the tournament in January",
).replace(
	"BATTLELINE",
	`BATTLELINE${[11, 12, 13, 14, 15, 16, 17, 18, 19]
		.map(
			(count) => `

Boyz (160 points)
  • ${count}x Boy
    • ${count}x Choppa
      ${count}x Slugga`,
		)
		.join("")}`,
);

/** Opens a window by its button in the settings of a unit. */
async function openFromPanel(page: Page, button: string, window: string) {
	await openFight(page);
	await showPanel(page, "attacker");
	await showPanel(page, "defender");
	await page.getByRole("button", { name: button }).first().click();
	const opened = getWindow(page, window);
	await expect(opened).toBeVisible();
	return opened;
}

/** Opens every part of the settings, or of a profile. */
async function openParts(parent: Page | Locator) {
	const closed = parent.locator("h3 > button[aria-expanded=false]");
	while (await closed.count()) await closed.first().click();
}

/** What the app can show, by names that complete "… fits every screen", each with how to get there. */
const SCREENS: Record<string, (page: Page) => Promise<unknown>> = {
	"the first page": openApp,
	"the example": async (page) => {
		await openApp(page);
		await page.getByRole("button", { name: "See an example" }).click();
	},
	"a fight": openFight,
	"a fight with all of its settings": async (page) => {
		await openApp(page);
		// It has several weapons, which can be moved.
		await chooseUnit(page, "Space Marines", "Redemptor Dreadnought");
		await chooseUnit(page, "Orks", "Nobz");
		await showPanel(page, "attacker");
		await showPanel(page, "defender");
		await openParts(page);
	},
	"a fight of several units": async (page) => {
		const picker = await openFromPanel(
			page,
			"Add an attacker",
			"Add an attacker",
		);
		await picker.getByRole("option", { name: "Redemptor Dreadnought" }).click();
		await expect(getFight(page)).toHaveText(
			"Hellblaster Squad, Redemptor Dreadnought vs Nobz",
		);
	},
	"the menu of saved fights": async (page) => {
		await openFight(page);
		await openSavedFights(page);
		await page.getByRole("button", { name: "Save this fight" }).click();
		await openSavedFights(page);
		// Phones have them in the menu, which says how an iPhone installs the app.
		const install = page.getByRole("button", { name: "Install the app" });
		if (await install.isVisible()) await install.click();
	},
	"the new name of a saved fight": async (page) => {
		await openFight(page);
		await openSavedFights(page);
		await page.getByRole("button", { name: "Save this fight" }).click();
		await page.getByRole("button", { name: "Rename", exact: true }).click();
	},
	"the choice of a unit": (page) =>
		openFromPanel(page, "Hellblaster Squad", "Choose the attacker"),
	"the full profile of a unit": async (page) => {
		const profile = await openFromPanel(
			page,
			"Full profile of Hellblaster Squad",
			"Hellblaster Squad",
		);
		await openParts(profile);
	},
	"the stratagems of a detachment": async (page) => {
		await openFight(page);
		await showPanel(page, "attacker");
		await page.getByRole("button", { name: "Use a stratagem" }).first().click();
		await page.getByRole("option", { name: "Gladius Task Force" }).click();
		await expect(
			page.getByRole("option", { name: "Storm of Fire" }),
		).toBeVisible();
	},
	"the list of the best attackers": async (page) => {
		const ranking = await openFromPanel(
			page,
			"Best attackers",
			"Best attackers against Nobz",
		);
		await expect(ranking.getByRole("listitem").first()).toBeVisible();
	},
	"my lists": async (page) => {
		await openApp(page);
		const myLists = await importLists(page, NIGHT_WATCH, LONG_LIST);
		// Phones show the units of the last one in their place.
		const back = myLists.getByRole("button", { name: "Back to my lists" });
		if (await back.isVisible()) await back.click();
	},
	"the units of a list": async (page) => {
		await openApp(page);
		await importLists(page, NIGHT_WATCH, LONG_LIST);
	},
	"a list with a defender to rank it against": async (page) => {
		await openApp(page);
		// The name of its defender is longer than narrow phones have room for on a button.
		await page.getByRole("button", { name: "See an example" }).click();
		const myLists = await importLists(page, NIGHT_WATCH);
		await expect(
			myLists.getByRole("button", { name: "Best against Khorne Berzerkers" }),
		).toBeVisible();
	},
	"the new name of a list": async (page) => {
		await openApp(page);
		const myLists = await importLists(page, LONG_LIST);
		await myLists.getByRole("button", { name: /^Rename/ }).click();
	},
	"the import of a list": async (page) => {
		await openApp(page);
		const myLists = await openMyLists(page);
		await myLists.getByRole("button", { name: "Import a list" }).click();
	},
	"the comparison of two lists": async (page) => {
		await openApp(page);
		const myLists = await importLists(page, LONG_LIST, NIGHT_WATCH);
		await myLists.getByRole("button", { name: "Against another list" }).click();
		const picks = getWindow(page, "Matchups").getByRole("button", {
			name: /^Attack together: .* against Nobz$/,
		});
		await expect(picks).toHaveCount(3);
		for (const pick of await picks.all()) await pick.click();
	},
	"the page of a crash": async (page) => {
		await openFight(page);
		await breakFight(page);
	},
	"How it works": (page) => page.goto("/how-it-works"),
	"What's new": (page) => page.goto("/changelog"),
	Privacy: (page) => page.goto("/privacy"),
	Terms: (page) => page.goto("/terms"),
};

for (const [name, open] of Object.entries(SCREENS)) {
	test(`${name} fits every screen`, async ({ page, isMobile }) => {
		await open(page);
		for (const size of isMobile ? PHONES : COMPUTERS) {
			await page.setViewportSize(size);
			await expect
				.poll(() => findProblems(page), {
					message: `${size.width} × ${size.height}`,
					timeout: 5_000,
				})
				.toEqual([]);
		}
	});
}
