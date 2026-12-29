import { describe, expect, test } from "@jest/globals";
import type { Effect } from "@/simulation/effects";
import { readMortalWounds, readMortalWoundsAbility } from "../mortal-wounds";

/** What a rule inflicts, without the type that every one of its effects has. */
function read(text: string) {
	return readMortalWounds(text).map(({ type, ...effect }) => effect);
}

describe("dice", () => {
	test.each([
		["roll six D6", 6],
		['roll one D6 for each enemy unit within 6" of this model', 1],
		["roll one D6 for each model in this unit", "models"],
		[
			"roll one D6 for each model in the bearer's unit that is within Engagement Range of that enemy unit",
			"models",
		],
		["roll one D6 for each Bomb Squig model in this unit", "part"],
		["roll one D6 for each model in that enemy unit", "targets"],
	])("can be what a rule says: %s", (dice, expected) => {
		expect(
			read(
				`Then ${dice}: for each 4+, that enemy unit suffers 1 mortal wound.`,
			),
		).toEqual([{ value: 4, dice: expected }]);
	});

	test("can't be told if they depend on what the unit is", () => {
		expect(
			read(
				"Roll one D6, or roll six D6 instead if your unit is a MONSTER unit: for each 4+, that enemy unit suffers 1 mortal wound.",
			),
		).toEqual([]);
	});
});

describe("results", () => {
	test("can inflict more the higher they are", () => {
		expect(
			read(
				"Roll one D6: on a 2-3, that enemy unit suffers 1 mortal wound; on a 4-5, that enemy unit suffers D3 mortal wounds; on a 6, that enemy unit suffers D3+3 mortal wounds.",
			),
		).toEqual([
			{
				value: 2,
				dice: 1,
				more: [
					{ value: 4, wounds: "D3" },
					{ value: 6, wounds: "D3+3" },
				],
			},
		]);
	});

	test("have to go up to a 6", () => {
		expect(
			read(
				"Roll one D6: on a 2-3, that enemy unit suffers D3 mortal wounds; on a 5-6, that enemy unit suffers 3 mortal wounds.",
			),
		).toEqual([]);
	});

	test("don't need a roll", () => {
		expect(
			read(
				'Select one visible enemy unit within 24" of this unit. That enemy unit suffers 2D3 mortal wounds.',
			),
		).toEqual([{ value: 1, dice: 1, wounds: "2D3" }]);
	});

	test("can hurt the unit too", () => {
		expect(
			read(
				"Roll one D6: On a 2+, that enemy unit suffers D6 mortal wounds. Then, your unit suffers 3D3 mortal wounds.",
			),
		).toEqual([
			{ value: 2, dice: 1, wounds: "D6", backfire: 6, ownWounds: "3D3" },
		]);
	});
});

describe("targets", () => {
	test("with a keyword can add to the roll", () => {
		expect(
			read(
				"Select one enemy unit and roll one D6, adding 1 to the result if that unit is a VEHICLE: on a 2-5, that unit suffers D3 mortal wounds; on a 6, that unit suffers 3 mortal wounds.",
			),
		).toEqual([
			{
				value: 2,
				dice: 1,
				wounds: "D3",
				more: [{ value: 6, wounds: "3" }],
				when: { target: "NON-VEHICLE" },
			},
			{
				value: 1,
				dice: 1,
				wounds: "D3",
				more: [{ value: 5, wounds: "3" }],
				when: { target: "VEHICLE" },
			},
		]);
	});

	test("with a keyword can suffer others instead", () => {
		expect(
			read(
				"Roll one D6: on a 2+, that enemy unit suffers D3 mortal wounds, or 2D3 mortal wounds instead if it is a MONSTER or VEHICLE unit.",
			),
		).toEqual([
			{
				value: 2,
				dice: 1,
				wounds: "D3",
				when: { target: "NON-MONSTER/VEHICLE" },
			},
			{ value: 2, dice: 1, wounds: "2D3", when: { target: "MONSTER/VEHICLE" } },
		]);
	});

	test.each([
		["one enemy MONSTER or VEHICLE unit", "MONSTER/VEHICLE"],
		["one enemy unit (excluding AIRCRAFT)", "NON-AIRCRAFT"],
	])("can be limited: %s", (enemy, target) => {
		expect(
			read(
				`Select ${enemy} and roll one D6: on a 4+, that enemy unit suffers 1 mortal wound.`,
			),
		).toEqual([{ value: 4, dice: 1, when: { target } }]);
	});
});

describe("abilities", () => {
	const D3 = { type: "mortalWounds", value: 2, dice: 1, wounds: "D3" } as const;
	const roll =
		"roll one D6: on a 2+, that enemy unit suffers D3 mortal wounds.";

	test.each<[string, Partial<Effect>]>([
		[
			"Each time this unit ends a Charge move, select one enemy unit, then",
			{ when: { attack: "melee", situation: "charged" } },
		],
		[
			"At the start of the Fight phase, select one enemy unit and",
			{ when: { attack: "melee" } },
		],
		[
			"Each time this model's unit fight, select one enemy unit and",
			{ when: { attack: "melee" } },
		],
		[
			"At the end of the Fight phase, select one enemy unit and",
			{ when: { attack: "melee" }, after: "attacks" } as Partial<Effect>,
		],
		[
			"In your Shooting phase, select one enemy unit and",
			{ when: { attack: "ranged" } },
		],
		[
			"In your Shooting phase, after this model has shot, select one enemy unit hit by one or more of those attacks and",
			{ when: { attack: "ranged" }, after: "hits" } as Partial<Effect>,
		],
	])("work in their phase: %s …", (when, expected) => {
		expect(
			readMortalWoundsAbility("Doom (Psychic)", `${when} ${roll}`),
		).toEqual({
			name: "Doom",
			side: "attack",
			effects: [{ ...D3, keywords: ["PSYCHIC"], ...expected }],
		});
	});

	test.each([
		"Each time this unit ends a Normal move, you can select one enemy unit it moved over and",
		"Once per battle, in your Shooting phase, select one enemy unit and",
		"At the start of the Fight phase, select one enemy unit. This model is destroyed, then",
	])("are the player's to switch on: %s …", (when) => {
		expect(readMortalWoundsAbility("Bombs", `${when} ${roll}`)?.optional).toBe(
			true,
		);
	});

	test("that destroy enemy models aren't a price", () => {
		const ability = readMortalWoundsAbility(
			"Stampede",
			`Each time this unit ends a Charge move, select one enemy unit and ${roll} If one or more enemy models are destroyed as a result, it must take a Battle-shock test.`,
		);

		expect(ability?.optional).toBeUndefined();
	});

	test("can be about one weapon", () => {
		const ability = readMortalWoundsAbility(
			"Shock Waves",
			"In your Shooting phase, each time you select a target for this model's plagueburst mortar, roll one D6: on a 6+, the unit being rolled for is struck by spores. After resolving those attacks, each unit struck by spores suffers D3 mortal wounds.",
		);

		expect(ability).toMatchObject({
			weapon: "plagueburst mortar",
			effects: [{ value: 6, wounds: "D3", after: "attacks" }],
		});
	});

	test.each([
		'When an enemy unit ends a move within 8" of this unit, ',
		"At the start of your opponent's Movement phase, select one enemy unit and ",
		"After resolving its attacks, if one or more enemy units were destroyed by those attacks, select one enemy unit and ",
	])("aren't read if they depend on the enemy: %s…", (when) => {
		expect(readMortalWoundsAbility("Trap", when + roll)).toBeUndefined();
	});
});
