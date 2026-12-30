import { test as base, expect } from "@playwright/test";
import { getFightPath, readFightHash } from "@/battle/share";
import { getFigure, getPicture, noteErrors } from "./app";
import { getListLink, NIGHT_WATCH } from "./lists";

/** A test of the live site, which fails if there's an error in the console. See playwright.site.config.ts. */
const test = base.extend({
	page: async ({ page }, use) => {
		const errors = noteErrors(page);
		await use(page);
		expect(errors, "errors in the console").toEqual([]);
	},
});

/** How likely it is that the target is destroyed, once the fight has been played out. */
const CHANCE = /\d%$/;

test("the example is played out with the real units", async ({ page }) => {
	await page.goto("/");
	await page.getByRole("button", { name: "See an example" }).click();
	await expect(getFigure(page, "destroyed")).toHaveText(CHANCE);
});

test("the best units against a target open as fights, which can be shared", async ({
	page,
}) => {
	await page.goto("/best-units-against");
	await page.getByRole("main").getByRole("link").first().click();
	const best = page
		.getByRole("main")
		.getByRole("listitem")
		.locator("a[href*='#fight=']")
		.first();
	const link = new URL((await best.getAttribute("href")) ?? "", page.url());
	await best.click();
	await expect(getFigure(page, "destroyed")).toHaveText(CHANCE);

	// The server plays out a shared fight too, for the texts and the picture of its link.
	await page.goto(getFightPath(readFightHash(link.hash) ?? ""));
	await expect(page).toHaveTitle(/ vs .+ – Cogitator$/);
	const picture = await getPicture(page);
	expect(picture.headers()["content-type"]).toBe("image/png");
	await expect(getFigure(page, "destroyed")).toHaveText(CHANCE);
});

test("a shared list opens with its units", async ({ page }) => {
	const units = await page.request.get("/units.json");
	await page.goto(await getListLink(NIGHT_WATCH, await units.json()));
	// The server reads it as well, for the name of the page and the texts and the picture of its link.
	await expect(page).toHaveTitle("Night Watch – Cogitator");
	const picture = await getPicture(page);
	expect(picture.headers()["content-type"]).toBe("image/png");
	await expect(
		page.getByRole("button", { name: "Attack with Redemptor Dreadnought" }),
	).toBeVisible();
});

test("players can sign in", async ({ page }) => {
	// The way to Google's page takes the database and the site's secrets. The page itself isn't needed.
	const google = "https://accounts.google.com/**";
	await page.route(google, (route) => route.fulfill({ body: "Google" }));
	await page.goto("/");
	await page.getByRole("button", { name: "Sign in" }).click();
	await expect(page.getByRole("button", { name: "Discord" })).toBeVisible();
	await page.getByRole("button", { name: "Google" }).click();
	await page.waitForURL(google);
});
