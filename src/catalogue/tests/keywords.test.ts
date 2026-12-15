import { describe, expect, test } from "@jest/globals";
import { isFor } from "../keywords";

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
