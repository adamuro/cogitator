import { runInNewContext } from "node:vm";
import { describe, expect, it } from "@jest/globals";
import { loadUnits, UNITS_SCRIPT } from "../units";

const UNITS = { units: ["Boyz", "Nobz"] };

/** Opens a page of the site and runs its script. The server sends these answers in turn, null for no answer at all. */
function openPage(pathname: string, answers: (Response | null)[]) {
	const asked: string[] = [];
	const fetch = async (address: string) => {
		asked.push(address);
		const answer = answers.shift();
		if (!answer) throw new TypeError("Failed to fetch");
		return answer;
	};
	const window = {};
	// The app runs in the same window as the script.
	Object.assign(globalThis, { window, fetch });
	runInNewContext(UNITS_SCRIPT, { window, fetch, location: { pathname } });
	return asked;
}

describe("loading the units", () => {
	it("starts with the page, and the app takes them from there", async () => {
		for (const path of ["/", "/fight/1abc"]) {
			const asked = openPage(path, [Response.json(UNITS)]);
			expect(asked).toEqual(["/units.json"]);
			expect(await loadUnits()).toEqual(UNITS);
			expect(asked).toHaveLength(1);
		}
	});

	it("waits for the app on pages that don't show any units", async () => {
		for (const path of ["/how-it-works", "/best-units-against/boyz"]) {
			const asked = openPage(path, [Response.json(UNITS)]);
			expect(asked).toEqual([]);
			expect(await loadUnits()).toEqual(UNITS);
			expect(asked).toEqual(["/units.json"]);
		}
	});

	it("asks again if the page didn't get them", async () => {
		for (const failure of [null, new Response("", { status: 500 })]) {
			const asked = openPage("/", [failure, Response.json(UNITS)]);
			expect(await loadUnits()).toEqual(UNITS);
			expect(asked).toHaveLength(2);
		}
	});

	it("fails if the app doesn't get them either, and asks anew the next time", async () => {
		const missing = new Response("", { status: 404 });
		openPage("/", [null, missing, Response.json(UNITS)]);
		await expect(loadUnits()).rejects.toThrow("The unit data is missing.");
		expect(await loadUnits()).toEqual(UNITS);
	});
});
