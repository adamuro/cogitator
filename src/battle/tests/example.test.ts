import { describe, expect, it } from "@jest/globals";
import { createExample, EXAMPLE_IDS, hasExample, isExample } from "../example";
import { getFightName } from "../saved";
import { EMPTY_BATTLE, setUnit } from "../sides";
import { attachUnit, createUnit } from "../unit";
import { createLeader, createSquad } from "./fixtures";

const hellblasters = createSquad({
	id: EXAMPLE_IDS.attacker,
	name: "Hellblaster Squad",
});
const berzerkers = createSquad({
	id: EXAMPLE_IDS.defender,
	name: "Khorne Berzerkers",
});
const datasheets = new Map(
	[hellblasters, berzerkers].map((unit) => [unit.id, unit]),
);

function getExample() {
	const example = createExample(datasheets);
	if (!example) throw new Error("There's no example.");
	return example;
}

describe("the example", () => {
	it("is the fight that picking its two units makes", () => {
		const picked = setUnit(
			setUnit(EMPTY_BATTLE, "attacker", createUnit(hellblasters, "Faction")),
			"defender",
			createUnit(berzerkers, "Faction"),
		);

		expect(getExample()).toEqual(picked);
		expect(getFightName(getExample())).toBe(
			"Hellblaster Squad vs Khorne Berzerkers",
		);
	});

	it("needs both of its units", () => {
		const attackerOnly = new Map([[hellblasters.id, hellblasters]]);

		expect(hasExample(datasheets)).toBe(true);
		for (const incomplete of [new Map(), attackerOnly]) {
			expect(hasExample(incomplete)).toBe(false);
			expect(createExample(incomplete)).toBeNull();
		}
	});

	it("stays the example while the player changes its units", () => {
		const example = getExample();
		const led = attachUnit(createUnit(hellblasters), createLeader());

		expect(isExample(example)).toBe(true);
		expect(isExample({ ...example, attackType: "melee" })).toBe(true);
		expect(isExample(setUnit(example, "attacker", led))).toBe(true);
	});

	it("ends once other units fight", () => {
		const example = getExample();
		const other = createUnit(createSquad());

		expect(isExample(setUnit(example, "attacker", other))).toBe(false);
		expect(isExample(setUnit(example, "defender", other))).toBe(false);
		expect(isExample(EMPTY_BATTLE)).toBe(false);
	});
});
