import { encodeFight, getFightPath } from "@/battle/share";
import { expect, getPicture, test } from "./app";
import { GREEN_TIDE, getListLink } from "./lists";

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
