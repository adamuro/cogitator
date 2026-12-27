import type { Page } from "@playwright/test";
import { getTargetPath, getUnitsOf, TARGETS_PATH } from "@/targets/page";
import type { Target } from "@/targets/types";
import {
	chooseUnit,
	expect,
	getFight,
	goBack,
	holdBack,
	openApp,
	showPanel,
	test,
} from "./app";
import { TARGETS } from "./targets";

const SLUG = "nobz";

function getTarget(slug: string): Target {
	const target = TARGETS[slug];
	if (!target) throw new Error(`There's no page for ${slug}.`);
	return target;
}

/** The card with the best units of an army, or of all of them. */
const getCard = (page: Page, name: string) =>
	page
		.getByRole("main")
		.getByRole("listitem")
		.filter({ has: page.getByRole("heading", { level: 2, name }) });

const getArmyMenu = (page: Page) =>
	page.getByRole("button", { name: /^Army:/ });

/** Has the page show the best fighters of an army. */
async function chooseFighters(page: Page, army: string) {
	await page.getByRole("button", { name: "Fighting" }).click();
	await getArmyMenu(page).click();
	await page.getByRole("option", { name: army, exact: true }).click();
	await expect(getArmyMenu(page)).toHaveAccessibleName(`Army: ${army}`);
}

test("every target is listed, and leads to its page", async ({ page }) => {
	// Once the units are there, the end of the page holds still. It moves up before, since the tests have fewer armies than
	// the page keeps room for.
	await openApp(page);
	await page.getByRole("link", { name: "Best units" }).click();
	await expect(
		page.getByRole("heading", { level: 1, name: "Best units against" }),
	).toBeVisible();
	await expect(page.getByRole("main").getByRole("link")).toHaveCount(
		Object.keys(TARGETS).length,
	);

	await page.getByRole("link", { name: "Deff Dread" }).click();
	await expect(page).toHaveURL(getTargetPath("deff-dread"));
	await expect(getFight(page)).toHaveText("Best units against a Deff Dread");
});

test("a target has the best units of all armies, and those of the army that the player chooses", async ({
	page,
}) => {
	const shooting = getUnitsOf(getTarget(SLUG), "Orks", "ranged");
	const fighting = getUnitsOf(getTarget(SLUG), "Orks", "melee");
	await page.goto(getTargetPath(SLUG));
	const all = getCard(page, "Best of all armies");
	const units = getCard(page, "Orks").getByRole("link");

	await expect(all.getByRole("link")).toHaveCount(6);
	await expect(all.getByRole("link").first()).toContainText(
		"Hellblaster Squad + Captain",
	);
	await expect(units).toHaveCount(3);
	await expect(units.first()).toContainText("Lootas");
	await expect(page.getByRole("main")).toContainText(
		"None of their own units can do it in five rounds: Blood Angels, Space Wolves, World Eaters",
	);

	await getArmyMenu(page).click();
	await page.getByRole("option", { name: "Orks" }).click();
	await expect(units).toHaveCount(shooting.length);

	await page.getByRole("button", { name: "Fighting" }).click();
	await expect(units).toHaveCount(fighting.length);
	await expect(units.first()).toContainText("Nobz + Warboss");
	await expect(units.first()).toContainText("110 points");
	await expect(units.first()).toContainText("5× Big choppa");
	await expect(getCard(page, "Space Marines")).toBeHidden();
	await expect(all).toBeVisible();
});

test("a chapter comes with the Space Marines, whose units it can take", async ({
	page,
}) => {
	await page.goto(getTargetPath(SLUG));
	await chooseFighters(page, "Blood Angels");
	await expect(getCard(page, "Blood Angels")).toContainText(
		"And every unit of the Space Marines",
	);
	await expect(getCard(page, "Space Marines")).toBeVisible();
	await expect(getCard(page, "Space Wolves")).toBeHidden();
});

test("a unit opens its fight, and going back leads to the target again", async ({
	page,
}) => {
	await page.goto(getTargetPath(SLUG));
	await chooseFighters(page, "World Eaters");
	await getCard(page, "World Eaters")
		.getByRole("link", { name: "Khorne Berzerkers" })
		.click();
	await expect(getFight(page)).toHaveText("Khorne Berzerkers vs Nobz");
	await expect(page).toHaveURL("/");
	await showPanel(page, "attacker");
	await expect(page.getByRole("button", { name: "Fighting" })).toHaveAttribute(
		"aria-pressed",
		"true",
	);

	await goBack(page);
	await expect(getFight(page)).toHaveText("Best units against Nobz");
});

test("the next target starts with the army that the player chose", async ({
	page,
}) => {
	await page.goto(getTargetPath(SLUG));
	await chooseFighters(page, "Orks");
	await page.getByRole("link", { name: "Deff Dread", exact: true }).click();

	await expect(getFight(page)).toHaveText("Best units against a Deff Dread");
	await expect(getArmyMenu(page)).toHaveAccessibleName("Army: Orks");
	await expect(page.getByRole("button", { name: "Fighting" })).toHaveAttribute(
		"aria-pressed",
		"true",
	);
});

test("a pressed link says that it's loading", async ({ page }) => {
	await page.goto(TARGETS_PATH);
	const sendTarget = await holdBack(page, `**${getTargetPath(SLUG)}?*`);
	const row = page.getByRole("link", { name: "Nobz" });
	const spinner = page.getByRole("img", { name: "Loading" });
	await row.click();
	await expect(row.filter({ has: spinner })).toBeVisible();
	await expect(spinner).toHaveCount(1);
	sendTarget();
	await expect(getFight(page)).toHaveText("Best units against Nobz");
	await expect(spinner).toHaveCount(0);

	// The app never comes, so that the test can look at the page that it takes the place of.
	await page.evaluate(() =>
		window.addEventListener("click", (event) => event.preventDefault()),
	);
	const fight = getCard(page, "Orks").getByRole("link", { name: "Lootas" });
	await fight.click();
	await expect(fight.filter({ has: spinner })).toBeVisible();
	await expect(spinner).toHaveCount(1);
	// The browser can show the same page again once the player goes back to it.
	await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
	await expect(spinner).toHaveCount(0);
});

test("players can try their own unit against the target", async ({ page }) => {
	await page.goto(getTargetPath(SLUG));
	await page.getByRole("link", { name: "Try your own unit" }).click();
	await expect(
		page.getByRole("heading", { name: "Who attacks Nobz?" }),
	).toBeVisible();
	await chooseUnit(page, "Space Marines", "Hellblaster Squad");
	await expect(getFight(page)).toHaveText("Hellblaster Squad vs Nobz");
});
