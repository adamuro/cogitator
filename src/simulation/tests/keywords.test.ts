import { describe, expect, it } from "@jest/globals";
import type { Effect } from "../effects";
import {
	fitsWeapon,
	hasAbility,
	matchesKeywords,
	parseKeyword,
} from "../keywords";
import { createWeapon } from "./fixtures";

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

describe("hasAbility", () => {
	const hazardous: Effect = { type: "keyword", value: "HAZARDOUS" };

	it("counts what a weapon always has, and what its attacks get", () => {
		const has = (weapon: Parameters<typeof createWeapon>[0]) =>
			hasAbility(createWeapon(weapon), "HAZARDOUS");

		expect(has({ keywords: ["HAZARDOUS"] })).toBe(true);
		expect(has({ effects: [hazardous] })).toBe(true);
		expect(
			has({ effects: [{ ...hazardous, when: { attack: "melee" } }] }),
		).toBe(false);
		expect(has({})).toBe(false);
	});

	it("doesn't depend on the value or the older name of an ability", () => {
		expect(hasAbility(createWeapon({ keywords: ["BLAST 2"] }), "BLAST")).toBe(
			true,
		);
		expect(
			hasAbility(createWeapon({ keywords: ["PISTOL"] }), "CLOSE-QUARTERS"),
		).toBe(true);
	});

	it("doesn't count what a rule takes away", () => {
		const lost: Effect = { type: "lostKeyword", value: "BLAST" };
		const has = (effect: Effect) =>
			hasAbility(
				createWeapon({ keywords: ["BLAST 2"], effects: [effect] }),
				"BLAST",
			);

		expect(has(lost)).toBe(false);
		expect(has({ ...lost, when: { weapon: "TORRENT" } })).toBe(true);
	});
});

describe("fitsWeapon", () => {
	it("checks the type of attack, the weapon's abilities and whether it's psychic", () => {
		const weapon = createWeapon({ keywords: ["PSYCHIC", "MELTA 2"] });

		expect(fitsWeapon(weapon)).toBe(true);
		expect(
			fitsWeapon(weapon, { attack: "ranged", weapon: "MELTA", psychic: true }),
		).toBe(true);
		expect(fitsWeapon(weapon, { attack: "melee" })).toBe(false);
		expect(fitsWeapon(weapon, { weapon: "NON-MELTA" })).toBe(false);
		expect(fitsWeapon(weapon, { psychic: false })).toBe(false);
	});

	it("knows that a rule can make a weapon psychic", () => {
		const psychic: Effect = { type: "keyword", value: "PSYCHIC" };
		const weapon = createWeapon({ effects: [psychic] });

		expect(fitsWeapon(weapon, { psychic: true })).toBe(true);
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
