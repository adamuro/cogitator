import type { Locator, Page } from "@playwright/test";
import { EXAMPLE_IDS } from "@/battle/example";
import { encodeFight, getFightAddress, getFightPath } from "@/battle/share";
import { getTargetPath, TARGETS_PATH } from "@/targets/page";
import {
	breakFight,
	chooseUnit,
	expect,
	getFight,
	getFigure,
	getWindow,
	importLists,
	ON_PURPOSE,
	openApp,
	openMyLists,
	openSavedFights,
	showPanel,
	test,
} from "./app";
import { CATALOGUE, DETAILS } from "./catalogue";
import { findProblems } from "./layout";
import { GREEN_TIDE, getListLink, NIGHT_WATCH } from "./lists";
import { lengthen } from "./long-names";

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

// Long names are what runs out of room first, so all of them are as long as real ones get.
const ATTACKER = lengthen("Hellblaster Squad");
const DEFENDER = lengthen("Nobz");
const SHORT_LIST = lengthen(NIGHT_WATCH);

/** A list whose name has to be cut short or takes several lines, with more units than a window has room for. */
const LONG_LIST = lengthen(GREEN_TIDE)
	.replace(
		"Green Tide",
		"The green tide of the Broken Moon, second version for the tournament in January",
	)
	.replace(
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

test.beforeEach(async ({ page }) => {
	for (const [path, units] of [
		["/units.json", CATALOGUE],
		["/details.json", DETAILS],
	] as const) {
		const body = lengthen(JSON.stringify(units));
		await page.route(path, (route) =>
			route.fulfill({ contentType: "application/json", body }),
		);
	}
});

/**
 * Opens a fight whose units have a character, and everything else that has a name. The app opens it itself, with the long
 * names, which the server doesn't have.
 */
async function openFight(page: Page) {
	const code = await encodeFight({
		v: 1,
		u: [
			[EXAMPLE_IDS.attacker, "captain"],
			["nobz", "warboss"],
		],
		g: ["storm-of-fire", null],
		d: [["gladius", "firestorm"], ["war-horde"]],
		e: ["fire-discipline", null],
	});
	await page.goto(getFightAddress(code));
	await expect(getFigure(page, "destroyed")).toBeVisible();
}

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

/** Scrolls to the button of an open menu. The menu stays next to it, even if another size moves it off the screen. */
async function scrollToMenu(page: Page) {
	await page
		.locator("[data-slot=popover-trigger][data-state=open]")
		.evaluateAll((buttons) => {
			for (const button of buttons) {
				button.scrollIntoView({ block: "center", behavior: "instant" });
			}
		});
}

/** What the app can show, by names that complete "… fits every screen", each with how to get there. */
const SCREENS: Record<string, (page: Page) => Promise<unknown>> = {
	"the first page": openApp,
	"the choice of a target": async (page) => {
		await openApp(page);
		await chooseUnit(
			page,
			"Space Marines",
			// Its name is a single word, which the question has in big letters.
			lengthen("Redemptor Dreadnought"),
		);
		await page.getByRole("option", { name: "Orks" }).click();
		await expect(page.getByRole("option", { name: DEFENDER })).toBeVisible();
	},
	"the example": async (page) => {
		await openApp(page);
		await page.getByRole("button", { name: "See an example" }).click();
	},
	"a fight": openFight,
	"a fight with all of its settings": async (page) => {
		await openFight(page);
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
		// It has several weapons, which can be moved.
		const added = lengthen("Redemptor Dreadnought");
		await picker.getByRole("option", { name: added }).click();
		await expect(getFight(page)).toContainText(`, ${added} vs ${DEFENDER}`);
		await openParts(page);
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
	"the choice of a unit": async (page) => {
		const other = lengthen("Redemptor Dreadnought");
		const picker = getWindow(page, "Choose the attacker");
		await openFight(page);
		await showPanel(page, "attacker");
		await page.getByRole("button", { name: "Saved attackers" }).click();
		await page.getByRole("button", { name: "Save this attacker" }).click();
		await page.getByRole("button", { name: ATTACKER }).first().click();
		await picker.getByRole("option", { name: other }).click();
		await expect(picker).toBeHidden();
		// It then starts with the unit from before, which had a character and was saved.
		await page.getByRole("button", { name: other }).first().click();
		await expect(picker.getByText("Recent attackers")).toBeVisible();
	},
	"the full profile of a unit": async (page) => {
		const profile = await openFromPanel(
			page,
			`Full profile of ${ATTACKER}`,
			ATTACKER,
		);
		await openParts(profile);
	},
	"the stratagems of a detachment": async (page) => {
		const used = lengthen("Storm of Fire");
		await openFight(page);
		await showPanel(page, "attacker");
		// The menu opens at the detachment of the one that's used.
		await page.getByRole("button", { name: used }).first().click();
		await expect(page.getByRole("option", { name: used })).toBeVisible();
	},
	"the list of the best attackers": async (page) => {
		const ranking = await openFromPanel(
			page,
			"Best attackers",
			`Best attackers against ${DEFENDER}`,
		);
		await expect(ranking.getByRole("listitem").first()).toBeVisible();
	},
	"my lists": async (page) => {
		await openApp(page);
		const myLists = await importLists(page, SHORT_LIST, LONG_LIST);
		// Phones show the units of the last one in their place.
		const back = myLists.getByRole("button", { name: "Back to my lists" });
		if (await back.isVisible()) await back.click();
	},
	"the units of a list": async (page) => {
		await openApp(page);
		await importLists(page, SHORT_LIST, LONG_LIST);
	},
	"a list with a defender to rank it against": async (page) => {
		await openFight(page);
		const myLists = await importLists(page, SHORT_LIST);
		await expect(
			myLists.getByRole("button", { name: `Best against ${DEFENDER}` }),
		).toBeVisible();
	},
	"the list of a link": async (page) => {
		// The app opens it itself, with the long names, which the server doesn't have.
		const units = JSON.parse(lengthen(JSON.stringify(CATALOGUE)));
		await page.goto(await getListLink(LONG_LIST, units));
		await expect(
			page.getByRole("button", { name: "Add to my lists" }),
		).toBeVisible();
	},
	"the QR code of a list": async (page) => {
		await openApp(page);
		const myLists = await importLists(page, LONG_LIST);
		await myLists.getByRole("button", { name: /^QR code of/ }).click();
		await expect(page.getByRole("img", { name: /^Link to/ })).toBeVisible();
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
		const myLists = await importLists(page, LONG_LIST, SHORT_LIST);
		await myLists.getByRole("button", { name: "Against another list" }).click();
		const picks = getWindow(page, "Matchups").getByRole("button", {
			name: new RegExp(`^Attack together: .* against ${DEFENDER}$`),
		});
		await expect(picks).toHaveCount(3);
		for (const pick of await picks.all()) await pick.click();
	},
	"a fight that's still loading": async (page) => {
		// Its units never come.
		await page.route("/units.json", () => {});
		await page.goto(getFightPath("anything"));
		await expect(page.getByText("Loading the fight…")).toBeVisible();
	},
	"an address without a page": (page) => page.goto(`/${ON_PURPOSE}`),
	"the page of a crash": async (page) => {
		await openFight(page);
		await breakFight(page);
	},
	"the list of targets": (page) => page.goto(TARGETS_PATH),
	"the best units against a target": (page) =>
		page.goto(getTargetPath("long-names")),
	"the best units of a chapter against a target": async (page) => {
		await page.goto(getTargetPath("long-names"));
		const menu = page.getByRole("button", { name: "Army: All armies" });
		await menu.click();
		await page.getByRole("option", { name: "Blood Angels" }).click();
		await page.getByRole("button", { name: "Army: Blood Angels" }).click();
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
				.poll(
					async () => {
						await scrollToMenu(page);
						return findProblems(page);
					},
					{ message: `${size.width} × ${size.height}`, timeout: 5_000 },
				)
				.toEqual([]);
		}
	});
}
