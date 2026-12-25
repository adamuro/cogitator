import type { Page } from "@playwright/test";
import { expect, openApp, openMenu, test } from "./app";

function getColor(page: Page): Promise<string> {
	return page.evaluate(() => getComputedStyle(document.body).backgroundColor);
}

test("the page follows the device, until the player switches its theme", async ({
	page,
}) => {
	await openApp(page);
	const light = await getColor(page);
	await page.emulateMedia({ colorScheme: "dark" });
	const dark = await getColor(page);
	expect(dark).not.toBe(light);

	await openMenu(page);
	const theme = page.getByRole("switch", { name: "Dark theme" });
	await expect(theme).toBeChecked();
	await theme.click();
	await expect(theme).not.toBeChecked();
	expect(await getColor(page)).toBe(light);

	// The browser keeps it.
	await page.reload();
	expect(await getColor(page)).toBe(light);
});
