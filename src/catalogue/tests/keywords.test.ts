import { describe, expect, test } from "@jest/globals";
import { isFor, isNamed } from "../keywords";

describe("keywords of rules", () => {
	test("are whole keywords of the unit, which a rule can name together", () => {
		const vehicle = ["ADEPTUS ASTARTES", "VEHICLE", "IMPERIUM"];
		expect(isFor({ keywords: ["ADEPTUS ASTARTES VEHICLE"] }, vehicle)).toBe(
			true,
		);
		expect(
			isFor({ keywords: ["ADEPTUS ASTARTES VEHICLE"] }, ["ADEPTUS ASTARTES"]),
		).toBe(false);
		expect(isFor({ keywords: ["ADEPTUS"] }, vehicle)).toBe(false);
	});

	test("can be plural", () => {
		expect(
			isFor({ keywords: ["WAR DOGS"] }, ["CHAOS KNIGHTS", "WAR DOG"]),
		).toBe(true);
		expect(isFor({ excluded: ["EPIC HEROES"] }, ["EPIC HERO"])).toBe(false);
	});

	test("can leave units out", () => {
		const keywords = { keywords: ["NECRONS"], excluded: ["MONSTER"] };
		expect(isFor(keywords, ["NECRONS", "INFANTRY"])).toBe(true);
		expect(isFor(keywords, ["NECRONS", "MONSTER"])).toBe(false);
	});

	test("are for every unit if a rule names none", () => {
		expect(isFor({}, ["ORKS"])).toBe(true);
	});
});

describe("names of weapons", () => {
	test("can be written in another way than on the datasheet", () => {
		expect(isNamed("Storm bolters", "Storm Bolter")).toBe(true);
		expect(isNamed("Wailing Doom", "The Wailing Doom")).toBe(true);
		expect(isNamed("Storm bolter", "Bolter")).toBe(false);
	});

	test("can be one of several", () => {
		const names = "Fidelis/Lance of Illumination";

		expect(isNamed(names, "Lance of Illumination")).toBe(true);
		expect(isNamed(names, "Lance")).toBe(false);
	});

	test("can be one profile of a weapon", () => {
		const strike = "Reaper chain-cleaver - strike";

		expect(isNamed(strike, "Reaper chain-cleaver", "strike")).toBe(true);
		expect(isNamed(strike, "Reaper chain-cleaver", "sweep")).toBe(false);
		expect(
			isNamed("Reaper chain-cleaver", "Reaper chain-cleaver", "sweep"),
		).toBe(true);
	});
});
