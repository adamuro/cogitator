import { runInNewContext } from "node:vm";
import { describe, expect, it, jest } from "@jest/globals";
import { BATTLE_KEY, FOLDED_KEY } from "../storage";
import { loadUnits, startUnits, UNITS_SCRIPT } from "../units";

const UNITS = { units: ["Boyz", "Nobz"] };
const FIGHT = { attacker: { name: "Boyz" }, defender: { name: "Nobz" } };

interface Opening {
	/** What the app remembers, and the page says that it opens with. */
	remembered?: unknown;
	/** Which panels the player has folded, if they have. */
	folded?: { attacker: boolean; defender: boolean };
	/** Whether a fight from a link opens in place of that. */
	isLink?: boolean;
	/** Whether the screen is as wide as a computer's. */
	isWide?: boolean;
}

/** Opens a page of the site and runs its script. The server sends these answers in turn, null for no answer at all. */
function openPage(
	pathname: string,
	answers: (Response | null)[],
	{ remembered, folded, isLink = false, isWide = false }: Opening = {},
) {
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
	const opening = isLink ? "link" : remembered ? "remembered" : undefined;
	const stored: Record<string, unknown> = {
		[BATTLE_KEY]: remembered,
		[FOLDED_KEY]: folded,
	};
	runInNewContext(UNITS_SCRIPT, {
		window,
		fetch,
		location: { pathname },
		document: { documentElement: { dataset: { opening } } },
		localStorage: {
			getItem: (key: string) => {
				const value = stored[key];
				return typeof value === "string"
					? value
					: JSON.stringify(value ?? null);
			},
		},
		matchMedia: () => ({ matches: isWide }),
		// The tests don't wait for it once they're done.
		setTimeout: (run: () => void, ms: number) => setTimeout(run, ms).unref(),
	});
	return asked;
}

describe("loading the units", () => {
	it("starts with the page, and the app takes them from there", async () => {
		for (const path of ["/", "/fight/1abc", "/list/1abc-1xyz"]) {
			const asked = openPage(path, [Response.json(UNITS)], { isWide: true });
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

	it("waits for the result of a fight that's there without them on phones", async () => {
		const openings: [path: string, Opening][] = [
			// Both panels are folded there until the player unfolds one.
			["/", { remembered: FIGHT }],
			["/", { remembered: FIGHT, folded: { attacker: true, defender: true } }],
			// The fight of a link comes with its page, and folds them.
			["/fight/1abc", { isLink: true }],
			[
				"/fight/1abc",
				{
					remembered: FIGHT,
					folded: { attacker: false, defender: false },
					isLink: true,
				},
			],
		];
		for (const [path, opening] of openings) {
			const asked = openPage(path, [Response.json(UNITS)], opening);
			const units = loadUnits();
			expect(asked).toEqual([]);
			startUnits();
			expect(await units).toEqual(UNITS);
			// The app can say so again, such as when the player changes the fight.
			startUnits();
			expect(asked).toEqual(["/units.json"]);
		}
	});

	it("doesn't wait for a result forever", async () => {
		jest.useFakeTimers();
		try {
			const asked = openPage("/", [Response.json(UNITS)], {
				remembered: FIGHT,
			});
			await jest.advanceTimersByTimeAsync(4000);
			expect(asked).toEqual([]);
			await jest.advanceTimersByTimeAsync(1000);
			expect(asked).toEqual(["/units.json"]);
		} finally {
			jest.useRealTimers();
		}
	});

	it("doesn't wait where a list opens, which needs them itself", () => {
		const opening: Opening = { remembered: FIGHT, isLink: true };
		const asked = openPage("/list/1abc-1xyz", [Response.json(UNITS)], opening);
		expect(asked).toEqual(["/units.json"]);
	});

	it("doesn't wait where something else needs them, or if there's no fight", () => {
		const openings: Opening[] = [
			// The panels are open on wide screens, and the app opens a link to the first page itself.
			{ remembered: FIGHT, isWide: true },
			{ remembered: FIGHT, isLink: true },
			// So does a panel that the player has left open.
			{ remembered: FIGHT, folded: { attacker: true, defender: false } },
			{ remembered: FIGHT, folded: { attacker: false, defender: true } },
			// The player still chooses a unit.
			{ remembered: { attacker: FIGHT.attacker, defender: null } },
			{ remembered: { attacker: null, defender: null } },
			// Something went wrong.
			{ remembered: "null" },
			{ remembered: "{" },
		];
		for (const opening of openings) {
			const asked = openPage("/", [Response.json(UNITS)], opening);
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
