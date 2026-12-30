import { encodeFight, getFightPath } from "@/battle/share";
import { TARGETS_PATH } from "@/targets/page";
import { expect, getPicture, ON_PURPOSE, test } from "./app";
import { GREEN_TIDE, getListLink } from "./lists";

/** Addresses that have no page, by what they're close to. */
const MISSING: Record<string, string> = {
	"the app": `/${ON_PURPOSE}`,
	"the best units against a target": `${TARGETS_PATH}/${ON_PURPOSE}`,
};

for (const [name, path] of Object.entries(MISSING)) {
	test(`a wrong address of ${name} says so, and leads to the app`, async ({
		page,
	}) => {
		const response = await page.goto(path);
		expect(response?.status()).toBe(404);
		await expect(page).toHaveTitle("Page not found – Cogitator");
		await expect(page.getByText("There's no page")).toBeVisible();

		await page.getByRole("link", { name: "Open Cogitator" }).click();
		await expect(page.getByText("Who attacks?")).toBeVisible();
		await expect(page).toHaveURL("/");
	});
}

/** Links that players send to others, by what they open. */
const SHARED: Record<string, () => Promise<string>> = {
	fight: async () => {
		const units: [[string], [string]] = [["boyz"], ["captain"]];
		return getFightPath(await encodeFight({ v: 1, u: units, g: [null, null] }));
	},
	list: () => getListLink(GREEN_TIDE),
};

for (const [name, getLink] of Object.entries(SHARED)) {
	test(`the preview of a link to a ${name} has a picture of it`, async ({
		page,
	}) => {
		const pictures: Buffer[] = [];
		// A broken link has the picture of the app in its place.
		const link = await getLink();
		for (const path of [link, `${link}-broken`]) {
			await page.goto(path);
			const response = await getPicture(page);
			expect(response.headers()["content-type"]).toBe("image/png");
			pictures.push(await response.body());
		}
		expect(pictures[0]).not.toEqual(pictures[1]);
	});
}
