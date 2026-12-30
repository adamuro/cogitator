import type { Locator, Page } from "@playwright/test";
import { EXAMPLE_IDS } from "@/battle/example";
import { addSavedFight } from "@/battle/saved";
import {
	encodeFight,
	getFightAddress,
	getFightPath,
	type SharedFight,
} from "@/battle/share";
import type { Side } from "@/battle/types";
import { SITE_TITLE } from "@/lib/site";
import { SAVED_KEY } from "@/lib/storage";
import {
	breakFight,
	chooseUnit,
	expect,
	getFight,
	getFigure,
	getWindow,
	goBack,
	holdBack,
	importLists,
	ON_PURPOSE,
	openApp,
	openFight,
	openLink,
	openMenu,
	openSavedFights,
	pressBelow,
	pressInHeader,
	read,
	seeCrash,
	shareFight,
	showPanel,
	test,
} from "./app";
import { NIGHT_WATCH } from "./lists";

const SHOOTING: SharedFight = {
	v: 1,
	u: [[EXAMPLE_IDS.attacker], ["nobz"]],
	g: [null, null],
};
/** The same with a second attacker. */
const WITH_BOYZ: SharedFight = {
	...SHOOTING,
	a: [{ v: 1, u: [["boyz"], null], g: [null, null] }],
};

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

test("nothing asks for a weapon while the first result is on its way", async ({
	page,
}) => {
	const send = await holdBack(page, "**/turbopack-worker-*");
	await openApp(page);
	await page.getByRole("button", { name: "See an example" }).click();
	await expect(page.getByText("Playing out the fight…")).toBeVisible();
	await expect(page.getByText("Add at least one weapon")).toBeHidden();
	const footer = page.locator("footer");
	await expect(footer).toBeAttached();
	await expect(footer).not.toBeInViewport();

	send();
	await expect(getFigure(page, "destroyed")).toHaveText(/^\d+%$/);
	await expect(page.getByText("Playing out the fight…")).toBeHidden();
});

test("the last fight's result doesn't wait for the units, which phones only ask for after it", async ({
	page,
	isMobile,
}) => {
	await openFight(page);
	const destroyed = await read(getFigure(page, "destroyed"));

	const asked: string[] = [];
	page.on("request", (request) => {
		const { pathname } = new URL(request.url());
		if (pathname === "/units.json") asked.push("units");
		if (pathname.includes("turbopack-worker")) asked.push("simulation");
	});
	const sendUnits = await holdBack(page, "/units.json");
	await page.reload();
	await expect(getFigure(page, "destroyed")).toHaveText(destroyed);
	await expect(page.getByText("Unit data from")).toBeHidden();

	sendUnits();
	await expect(page.getByText("Unit data from")).toBeVisible();
	expect(asked).toEqual(
		isMobile ? ["simulation", "units"] : ["units", "simulation"],
	);
});

/** Links to a fight with one attacker and to one with several, each with what the browser would play it out from. */
const LINKS: [name: string, SharedFight, needed: string][] = [
	["Hellblaster Squad vs Nobz", SHOOTING, "fight"],
	["Hellblaster Squad, Boyz vs Nobz", WITH_BOYZ, "attackers"],
];

for (const [name, fight, needed] of LINKS) {
	test(`the server plays out a link to ${name}, which phones show before the app has loaded`, async ({
		page,
		isMobile,
	}) => {
		let asked = 0;
		page.on("request", (request) => {
			if (request.url().endsWith("/units.json")) asked++;
		});
		await page.addInitScript(() => {
			const playedOut: string[] = [];
			const post = Worker.prototype.postMessage;
			Worker.prototype.postMessage = function (request: object) {
				playedOut.push(...Object.keys(request));
				post.call(this, request);
			};
			Object.assign(window, { playedOut });
		});
		const sendScripts = await holdBack(page, "**/_next/static/chunks/*.js");
		const sendUnits = await holdBack(page, "/units.json");
		const loading = page.getByText("Loading the fight…");
		const destroyed = getFigure(page, "destroyed");
		const models = page
			.getByRole("heading", { name: "Models", exact: true })
			.first();

		await page.goto(getFightPath(await encodeFight(fight)), {
			waitUntil: "commit",
		});
		await expect(page).toHaveTitle(`${name} – Cogitator`);
		await expect(page.getByText("Who attacks?")).toBeHidden();
		if (isMobile) {
			await expect(destroyed).toHaveText(/\d%$/);
			await expect(loading).toBeHidden();
		} else {
			// There, the app puts the figures where there's room for them, and the settings next to them.
			await expect(loading).toBeVisible();
			await expect(destroyed).toBeHidden();
			await expect.poll(() => asked).toBe(1);
		}
		expect(asked).toBe(isMobile ? 0 : 1);

		// The app takes over without the units, which phones only ask for then.
		sendScripts();
		await page.waitForURL("/");
		await expect(getFight(page)).toHaveText(name);
		await expect(destroyed).toHaveText(/\d%$/);
		await expect(loading).toBeHidden();
		await expect.poll(() => asked).toBe(1);
		// The settings wait for them, so that they don't move once the rest of them is there.
		await expect(models).toBeHidden();

		sendUnits();
		await expect(page.getByText("Unit data from")).toBeVisible();
		if (!isMobile) await expect(models).toBeVisible();
		expect(asked).toBe(1);
		// Only one of several attackers on its own, which the player can look at next.
		expect(await page.evaluate("playedOut")).not.toContain(needed);
	});
}

test("the server keeps the page of a shared link, and only plays it out for the first visit", async ({
	request,
}) => {
	const link = getFightPath(await encodeFight(SHOOTING));
	await expect
		.poll(async () => (await request.get(link)).headers()["x-nextjs-cache"])
		.toBe("HIT");
});

test("a shared link shows its result first on phones, even if the player left the settings open", async ({
	page,
	isMobile,
}) => {
	await openFight(page);
	const show = page.getByRole("button", { name: "Show the attacker" });
	const hide = page.getByRole("button", { name: "Hide the attacker" });
	await (isMobile ? show : hide).click();
	await expect(isMobile ? hide : show).toBeVisible();

	// Phones have them above the result, and other screens next to it, where they stay the way that they are.
	await openLink(page, getFightPath(await encodeFight(SHOOTING)));
	await expect(show).toBeVisible();
	await expect(getFigure(page, "destroyed")).toBeInViewport();
});

test("a broken link says so, and leaves the player's own fight", async ({
	page,
}) => {
	await openFight(page);
	await openLink(page, getFightPath("anything"));
	await expect(
		page.getByText("The fight in this link couldn't be opened."),
	).toBeVisible();
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
	await expect(page).toHaveTitle(SITE_TITLE);
});

test("a link from Best units says that its fight is loading, from the first moment until it's there", async ({
	page,
}) => {
	const loading = page.getByText("Loading the fight…");
	let asked = 0;
	page.on("request", (request) => {
		if (request.url().endsWith("/units.json")) asked++;
	});
	const sendScripts = await holdBack(page, "**/_next/static/chunks/*.js");
	const sendUnits = await holdBack(page, "/units.json");
	await page.goto(getFightAddress(await encodeFight(SHOOTING)), {
		waitUntil: "commit",
	});
	await expect(loading).toBeVisible();
	await expect(page.getByText("Who attacks?")).toBeHidden();
	// The units are on their way before the app can ask for them.
	await expect.poll(() => asked).toBe(1);

	// The app has loaded once it asks for what plays out the fights, and then waits for the units.
	const simulation = page.waitForRequest("**/turbopack-worker-*");
	sendScripts();
	await simulation;
	await expect(loading).toBeVisible();
	sendUnits();
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
	await expect(getFigure(page, "destroyed")).toHaveText(/^\d+%$/);
	await expect(loading).toBeHidden();
	// It didn't ask for them again.
	expect(asked).toBe(1);
});

test("a link from Best units also opens where the app is open already", async ({
	page,
}) => {
	const open = async (defender: string) => {
		const code = await encodeFight({
			v: 1,
			u: [[EXAMPLE_IDS.attacker], [defender]],
			g: [null, null],
		});
		await page.goto(getFightAddress(code));
	};
	await openApp(page);
	await open("nobz");
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
	await expect(getFigure(page, "destroyed")).toBeVisible();
	await open("captain");
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Captain");
});

test("what plays out the fights loads before there's one", async ({ page }) => {
	const script = page.waitForRequest("**/turbopack-worker-*");
	await openApp(page);
	await script;
});

/** What has the app play out a fight after its script didn't load, by when that is. */
const RECOVERIES: Record<string, (page: Page) => Promise<void>> = {
	"when the player tries again": (page) =>
		page.getByRole("button", { name: "Try again" }).click(),
	"with the next change": (page) => pressInHeader(page, "Swap sides"),
	"once the connection is back": (page) =>
		page.evaluate(() => {
			window.dispatchEvent(new Event("online"));
		}),
};

for (const [when, recover] of Object.entries(RECOVERIES)) {
	test(`a fight whose script didn't load is played out ${when}`, async ({
		page,
	}) => {
		// It's broken when the page opens, and for the first fight.
		let sent = 0;
		await page.route("**/turbopack-worker-*", (route) =>
			++sent <= 2
				? route.fulfill({
						contentType: "text/javascript",
						body: `throw new Error("${ON_PURPOSE}")`,
					})
				: route.continue(),
		);
		await openApp(page);
		await expect.poll(() => sent).toBe(1);
		await page.getByRole("button", { name: "See an example" }).click();
		const failure = page.getByText("part of Cogitator didn't load");
		await expect(failure).toBeVisible();

		await recover(page);
		await expect(getFigure(page, "destroyed")).toHaveText(/^\d+%$/);
		await expect(failure).toBeHidden();
	});
}

test("a fight that can't be simulated says so, and isn't tried again", async ({
	page,
}) => {
	await page.route("**/turbopack-worker-*", (route) =>
		route.fulfill({
			contentType: "text/javascript",
			body: "onmessage = ({ data }) => postMessage({ id: data.id, isFailed: true })",
		}),
	);
	await openApp(page);
	await page.getByRole("button", { name: "See an example" }).click();
	await expect(page.getByText("can't be simulated")).toBeVisible();
	await expect(page.getByRole("button", { name: "Try again" })).toBeHidden();
});

test("a unit without a weapon for its attack asks for one", async ({
	page,
}) => {
	await openApp(page);
	await chooseUnit(page, "Orks", "Warboss");
	await chooseUnit(page, "Space Marines", "Captain");
	await expect(getFigure(page, "destroyed")).toBeVisible();
	await showPanel(page, "attacker");
	await page.getByRole("button", { name: "Shooting" }).click();
	await expect(page.getByText("Add at least one weapon")).toBeVisible();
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
}) => {
	await openFight(page);
	const destroyed = await read(getFigure(page, "destroyed"));
	const link = await shareFight(page);

	// Someone who has another fight opens it.
	await chooseUnit(page, "Orks", "Boyz");
	await chooseUnit(page, "Space Marines", "Captain");
	await expect(getFight(page)).toHaveText("Boyz vs Captain");
	await openLink(page, link);
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
	await expect(getFigure(page, "destroyed")).toHaveText(destroyed);
	await expect(page).toHaveTitle("Hellblaster Squad vs Nobz – Cogitator");

	// The page is named after the shared fight for as long as that's on show.
	await pressInHeader(page, "Back to your fight");
	await expect(getFight(page)).toHaveText("Boyz vs Captain");
	await expect(page).toHaveTitle(SITE_TITLE);
});

test("a shared fight stays as the player changed it when they come back from another page", async ({
	page,
}) => {
	await openApp(page);
	await chooseUnit(page, "Orks", "Boyz");
	await chooseUnit(page, "Space Marines", "Captain");
	await openLink(page, getFightPath(await encodeFight(SHOOTING)));
	const slain = getFigure(page, "models slain on average");
	const shared = await read(slain);
	await showPanel(page, "attacker");
	await page.getByRole("button", { name: "More Hellblaster" }).click();
	await expect(slain).not.toHaveText(shared);
	const changed = await read(slain);

	await pressBelow(page, "How it works");
	await expect(
		page.getByRole("heading", { name: "How it works" }),
	).toBeVisible();
	await goBack(page);
	await expect(slain).toHaveText(changed);
	await expect(page).toHaveTitle(SITE_TITLE);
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

/** The units that the player used last on a side, where they choose one. */
function getRecent(page: Page, side: Side): Locator {
	return page
		.getByRole("group", { name: `Recent ${side}s` })
		.getByRole("option");
}

test("the units used last come first when the player changes one, set up as they were", async ({
	page,
}) => {
	const recent = getRecent(page, "attacker");
	const slain = getFigure(page, "models slain on average");
	/** Puts another unit in the place of the attacker. */
	const change = async (from: string, to: Locator) => {
		await showPanel(page, "attacker");
		await page.getByRole("button", { name: from, exact: true }).click();
		await to.click();
		await expect(getWindow(page, "Choose the attacker")).toBeHidden();
	};
	await openFight(page);
	const before = await read(slain);
	await showPanel(page, "attacker");
	await page.getByRole("button", { name: "More Hellblaster" }).click();
	await expect(slain).not.toHaveText(before);
	const changed = await read(slain);
	await change(
		"Hellblaster Squad",
		page.getByRole("option", { name: "Redemptor Dreadnought" }),
	);
	await expect(getFight(page)).toHaveText("Redemptor Dreadnought vs Nobz");

	// They're still there the next time.
	await page.reload();
	await expect(getFigure(page, "destroyed")).toBeVisible();
	await change("Redemptor Dreadnought", recent);
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
	await expect(slain).toHaveText(changed);
	await page
		.getByRole("button", { name: "Hellblaster Squad", exact: true })
		.click();
	await expect(recent).toHaveText([/^Redemptor Dreadnought\d+$/]);
});

test("the units used last also come before the armies, each on their side", async ({
	page,
}) => {
	await openFight(page);
	await goBack(page);
	await page.getByRole("option", { name: "Boyz" }).click();
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Boyz");
	await goBack(page);
	await page.getByRole("button", { name: "Orks, back to all armies" }).click();
	await expect(getRecent(page, "defender")).toHaveText([/^Nobz\d+$/]);
	await expect(getRecent(page, "attacker")).toHaveCount(0);

	// A search looks for units in all books, which has them where they belong.
	const search = page.getByPlaceholder("Search units");
	await search.fill("nob");
	await expect(page.getByRole("option", { name: "Nobz" })).toHaveCount(1);
	await search.clear();
	await getRecent(page, "defender").click();
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
});

test("the search knows units by other spellings, and with mistakes", async ({
	page,
}) => {
	await openApp(page);
	const search = page.getByPlaceholder("Search units");
	const found = page.getByRole("option");
	await search.fill("hellblatsers");
	await expect(found).toHaveText([/^Hellblaster Squad/]);
	await search.press("Enter");
	await search.fill("ork nobs");
	await expect(found).toHaveText([/^Nobz/]);
	await search.press("Enter");
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
});

test("a saved unit has its name among the units used last, and opens as it was saved", async ({
	page,
}) => {
	const settings = page.locator("#defender-details");
	const inCover = settings.getByRole("button", { name: "In cover" });
	/** What the card about the situation says while it's closed, as it is for a new unit. */
	const said = settings.getByRole("listitem").filter({ hasText: "In cover" });
	const recent = getRecent(page, "defender");
	await openFight(page);
	await showPanel(page, "defender");
	await settings.getByRole("button", { name: "Situation" }).click();
	await inCover.click();
	await settings.getByRole("button", { name: "Saved defenders" }).click();
	await page.getByRole("button", { name: "Save this defender" }).click();
	const toast = page.getByRole("status");
	await toast.getByRole("button", { name: "Rename" }).click();
	await toast.getByRole("textbox", { name: "Name" }).fill("Krumpers");
	await page.keyboard.press("Enter");
	await expect(toast.getByRole("textbox")).toBeHidden();

	// What's true of one fight doesn't make it another unit.
	await inCover.click();
	await settings.getByRole("button", { name: "Nobz", exact: true }).click();
	await page.getByRole("option", { name: "Boyz" }).click();
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Boyz");
	await expect(said).toHaveCount(0);
	await settings.getByRole("button", { name: "Boyz", exact: true }).click();
	await expect(recent).toHaveText([/^Krumpers\(saved\)\d+$/]);
	await recent.click();
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
	await expect(said).toBeVisible();
});

test("saved units keep their names if they have to do without their stratagems", async ({
	page,
}) => {
	// An update did away with that of the defender, and with that of the second attacker.
	const saved = addSavedFight(
		addSavedFight([], "Krumpers", {
			v: 1,
			u: [null, ["nobz"]],
			g: [null, "gone"],
		}),
		"Plasma for days",
		{ v: 1, u: [[EXAMPLE_IDS.attacker], null], g: ["gone", null] },
	);
	await page.addInitScript(([key, units]) => localStorage.setItem(key, units), [
		SAVED_KEY,
		JSON.stringify(saved),
	] as const);
	await openApp(page);
	await chooseUnit(page, "Space Marines", "Redemptor Dreadnought");
	await page.getByRole("option", { name: "Krumpers" }).click();
	await expect(getFight(page)).toHaveText("Redemptor Dreadnought vs Nobz");
	await showPanel(page, "defender");
	const defender = page.locator("#defender-details");
	await defender.getByRole("button", { name: "Nobz", exact: true }).click();
	await page.getByRole("option", { name: "Boyz" }).click();
	await expect(getFight(page)).toHaveText("Redemptor Dreadnought vs Boyz");
	await defender.getByRole("button", { name: "Boyz", exact: true }).click();
	await expect(getRecent(page, "defender")).toHaveText([
		/^Krumpers\(saved\)\d+$/,
	]);
	await page.keyboard.press("Escape");

	await showPanel(page, "attacker");
	const add = page.getByRole("button", { name: "Add an attacker" });
	await add.click();
	await page.getByRole("option", { name: "Plasma for days" }).click();
	await page.getByRole("button", { name: "Remove Hellblaster Squad" }).click();
	await add.click();
	await expect(getRecent(page, "attacker")).toHaveText([
		/^Plasma for days\(saved\)\d+$/,
	]);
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

test("a token that a unit gets changes the result, and its card says so when it's closed", async ({
	page,
}) => {
	await openApp(page);
	await chooseUnit(page, "Orks", "Nobz");
	await chooseUnit(page, "Space Marines", "Intercessor Squad");
	const slain = getFigure(page, "models slain on average");
	const before = Number.parseFloat(await read(slain));

	await showPanel(page, "attacker");
	const toggle = page.getByRole("button", { name: "Wargear", exact: true });
	await toggle.click();
	await expect(
		page.getByText("Change one hit or wound roll to a 6"),
	).toBeVisible();
	const more = page.getByRole("button", { name: "More Lucky Charm" });
	await more.click();
	// One for every five models.
	await expect(more).toBeDisabled();
	await expect
		.poll(async () => Number.parseFloat(await read(slain)))
		.toBeGreaterThan(before);

	await toggle.click();
	await expect(page.getByText("1× Lucky Charm")).toBeVisible();
});

test("phones show the result at the bottom of the screen while it's further down the page", async ({
	page,
	isMobile,
}) => {
	// While it's out of sight, it's still on the page, but inert.
	const bar = page.locator("button:not([inert])", {
		hasText: "Go to the result",
	});
	const slain = getFigure(page, "models slain on average");
	/** Moves the page in one step, as the End key does, so that the result is never in view on the way. */
	const jump = (to: "start" | "end") =>
		page.evaluate((to) => {
			const top = to === "end" ? document.body.scrollHeight : 0;
			window.scrollTo({ top, behavior: "instant" });
		}, to);
	await openFight(page);
	await expect(bar).toBeHidden();
	await showPanel(page, "attacker");
	await jump("start");
	await expect(bar).toBeVisible({ visible: isMobile });

	await jump("end");
	await expect(bar).toBeHidden();
	await jump("start");
	await expect(bar).toBeVisible({ visible: isMobile });
	if (!isMobile) return;

	await expect(slain).not.toBeInViewport();
	await bar.click();
	await expect(slain).toBeInViewport();
	await expect(bar).toBeHidden();
});

test("the settings and the full profile of a unit name the rules that aren't counted", async ({
	page,
}) => {
	const nameUncounted = (names: string) =>
		page.getByText(`Not counted: ${names}`, { exact: true });
	await openFight(page);
	await showPanel(page, "attacker");
	await expect(nameUncounted("Spare Cells")).toBeVisible();
	// It's a rule for shooting.
	await page.getByRole("button", { name: "Fighting", exact: true }).click();
	await expect(nameUncounted("Spare Cells")).toBeHidden();

	await page
		.getByRole("button", { name: "Choose a detachment" })
		.first()
		.click();
	await page.getByRole("option", { name: "Firestorm Assault Force" }).click();
	await expect(nameUncounted("Trial by Fire")).toBeVisible();
	await page.keyboard.press("Escape");

	await page
		.getByRole("button", { name: "Full profile of Hellblaster Squad" })
		.click();
	const profile = getWindow(page, "Hellblaster Squad");
	await profile.getByRole("button", { name: "Abilities" }).click();
	await expect(profile.getByRole("listitem")).toHaveText([
		/^Attached Unit/,
		/^Spare Cells.*Could change a fight/,
		/^Marked Target.*Could change a fight/,
		/^Deep Strike/,
	]);
	await expect(
		profile.getByRole("list", { name: "Not counted" }).getByRole("listitem"),
	).toHaveCount(3);
	await profile.getByRole("button", { name: "Close" }).click();

	// What only helps other units matters once there are some.
	await openLink(page, getFightPath(await encodeFight(WITH_BOYZ)));
	await showPanel(page, "attacker");
	await expect(nameUncounted("Spare Cells, Marked Target")).toBeVisible();
});

test("a saved fight opens again after another one", async ({ page }) => {
	await openFight(page);
	await openSavedFights(page);
	await page.getByRole("button", { name: "Save this fight" }).click();
	// The menu closes by itself then, and a toast says that it's saved.
	await expect(
		page.getByRole("status").getByText("Saved", { exact: true }),
	).toBeVisible();
	await pressInHeader(page, "Swap sides");
	await expect(getFight(page)).toHaveText("Nobz vs Hellblaster Squad");

	await openSavedFights(page);
	await page
		.getByRole("button", { name: /^Hellblaster Squad vs Nobz/ })
		.click();
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
});

test("a bug is reported on GitHub, with the link to the fight on show", async ({
	page,
}) => {
	await openFight(page);
	await openMenu(page);
	const report = page.getByRole("link", { name: "Report a bug" });
	await expect(report).toHaveAttribute("target", "_blank");
	await expect(report).toHaveAttribute(
		"href",
		/^https:\/\/github\.com\/adamuro\/cogitator\/issues\/new\/choose\?link=/,
	);

	const address = new URL((await report.getAttribute("href")) ?? "");
	const link = new URL(address.searchParams.get("link") ?? "");
	await page.evaluate(() => localStorage.clear());
	await openLink(page, link.pathname);
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
});

test("a crash is reported with what went wrong and the fight, which then makes way for a new one", async ({
	page,
}) => {
	await openFight(page);
	await breakFight(page);
	const report = page.getByRole("link", { name: "Report a bug" });
	await expect(report).toHaveAttribute(
		"href",
		/^https:\/\/github\.com\/adamuro\/cogitator\/issues\/new\?template=2-bug\.yml&.*&link=/,
	);
	const address = new URL((await report.getAttribute("href")) ?? "");
	expect(address.searchParams.get("what")).toContain(ON_PURPOSE);

	await page.getByRole("button", { name: "Start a new fight" }).click();
	await expect(
		page.getByRole("heading", { name: "Who attacks?" }),
	).toBeVisible();
	await expect(page.getByRole("option").first()).toBeVisible();

	// Whoever reads the report sees the same crash.
	const link = new URL(address.searchParams.get("link") ?? "");
	await openLink(page, link.pathname);
	await seeCrash(page);
});

test("phones install the app from the menu", async ({
	page,
	browserName,
	isMobile,
}) => {
	await openApp(page);
	const row = page.getByRole("button", { name: "Install the app" });
	if (browserName === "webkit") {
		// Safari can't ask, so the menu says how it's done, on iPhones and iPads.
		if (!isMobile) return expect(row).toBeHidden();
		await openMenu(page);
		const step = page.getByText("Add to Home Screen");
		await expect(step).not.toBeInViewport();
		await row.click();
		await expect(step).toBeInViewport();
		return;
	}

	// Chrome says that the app can be installed, which it doesn't in tests.
	const isKept = await page.evaluate(() => {
		const event = new Event("beforeinstallprompt", { cancelable: true });
		const prompt = async () => {
			document.title = "Asked";
		};
		window.dispatchEvent(Object.assign(event, { prompt }));
		return event.defaultPrevented;
	});
	// Wide screens don't have the menu, so there Chrome may show a bar of its own.
	expect(isKept).toBe(isMobile);
	if (!isMobile) return;

	await openMenu(page);
	await row.click();
	await expect(page).toHaveTitle("Asked");
	await openMenu(page);
	await expect(page.getByRole("link", { name: "Report a bug" })).toBeVisible();
	await expect(row).toBeHidden();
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
	await pressBelow(page, "How it works");
	await expect(
		page.getByRole("heading", { level: 1, name: "How it works" }),
	).toBeVisible();
	await page.getByRole("link", { name: "Cogitator", exact: true }).click();
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
});
