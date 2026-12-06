import { describe, expect, it } from "@jest/globals";
import { matchesKeywords, parseKeyword } from "../keywords";

describe("parseKeyword", () => {
	it("reads abilities with a value", () => {
		expect(parseKeyword("Rapid Fire 2")).toMatchObject({
			name: "RAPID FIRE",
			value: { count: 0, bonus: 2 },
		});
		expect(parseKeyword("SUSTAINED HITS D3")).toMatchObject({
			name: "SUSTAINED HITS",
			value: { count: 1, sides: 3 },
		});
	});

	it("reads abilities that need a target", () => {
		expect(parseKeyword("ANTI-MONSTER/VEHICLE 4+")).toMatchObject({
			name: "ANTI",
			roll: 4,
			target: "MONSTER/VEHICLE",
		});
		expect(parseKeyword("LETHAL HITS: NON-MONSTER/VEHICLE")).toMatchObject({
			name: "LETHAL HITS",
			target: "NON-MONSTER/VEHICLE",
		});
	});

	it("treats Pistol as Close-Quarters", () => {
		expect(parseKeyword("PISTOL")?.name).toBe("CLOSE-QUARTERS");
	});

	it("returns null for unknown abilities", () => {
		expect(parseKeyword("PLASMA WARHEAD")).toBeNull();
		expect(parseKeyword("PSYCHIC ASSASSIN")).toBeNull();
	});
});

describe("matchesKeywords", () => {
	it("accepts any of the keywords", () => {
		expect(matchesKeywords("MONSTER/VEHICLE", ["VEHICLE"])).toBe(true);
		expect(matchesKeywords("MONSTER/VEHICLE", ["INFANTRY"])).toBe(false);
	});

	it("rejects all of the keywords after NON", () => {
		expect(matchesKeywords("NON-MONSTER/VEHICLE", ["INFANTRY"])).toBe(true);
		expect(matchesKeywords("NON-MONSTER/VEHICLE", ["MONSTER"])).toBe(false);
	});
});
