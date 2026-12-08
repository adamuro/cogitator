import { describe, expect, test } from "@jest/globals";
import { readAbility } from "../abilities";

function read(description: string) {
	return readAbility("Ability", description).map(
		({ name, ...ability }) => ability,
	);
}

describe("abilities that always apply", () => {
	test("modify attacks", () => {
		expect(read("This unit's melee attacks have: +1 A. +1 S.")).toEqual([
			{
				side: "attack",
				effects: [
					{ type: "attacks", value: 1, when: { attack: "melee" } },
					{ type: "strength", value: 1, when: { attack: "melee" } },
				],
			},
		]);
	});

	test("modify attacks against the unit", () => {
		expect(
			read(
				"Each time an attack is allocated to this model, subtract 1 from the Damage characteristic of that attack.",
			),
		).toEqual([
			{
				side: "defence",
				effects: [{ type: "damage", value: -1 }],
				single: true,
			},
		]);
	});

	test("depend on things that the simulation knows", () => {
		expect(
			read(
				"Each time this model makes a melee attack that targets a MONSTER or VEHICLE unit, if this model made a Charge move this turn, you can re-roll the Wound roll.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{
						type: "rerollWounds",
						value: "failed",
						when: {
							attack: "melee",
							target: "MONSTER/VEHICLE",
							situation: "charged",
						},
					},
				],
				single: true,
			},
		]);
	});

	test("affect the unit that a character leads", () => {
		expect(
			read(
				"While this model is leading a unit, models in that unit have the Feel No Pain 5+ ability.",
			),
		).toEqual([
			{
				side: "defence",
				effects: [{ type: "feelNoPain", value: 5 }],
				leading: true,
			},
		]);
	});

	test("only affect one weapon", () => {
		expect(
			read(
				"Each time this model makes an attack with its volcano cannon that targets a VEHICLE unit, add 1 to the Wound roll.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "woundRoll", value: 1, when: { target: "VEHICLE" } }],
				single: true,
				weapon: "volcano cannon",
			},
		]);
	});
});

describe("optional abilities", () => {
	test("depend on things that only the player knows", () => {
		expect(
			read(
				"Each time a model in this unit makes an attack, re-roll a Hit roll of 1. If the target is within range of an objective marker, you can re-roll the Hit roll instead.",
			),
		).toEqual([
			{ side: "attack", effects: [{ type: "rerollHits", value: "ones" }] },
			{
				side: "attack",
				effects: [{ type: "rerollHits", value: "failed" }],
				optional: true,
			},
		]);
	});

	test("cover the whole list below an unknown condition", () => {
		const [ability, ...others] = read(
			"In a turn this unit was set up on the battlefield: This unit's attacks have +1 AP. This unit's melee attacks have [LANCE].",
		);
		expect(ability?.optional).toBe(true);
		expect(ability?.effects).toHaveLength(2);
		expect(others).toEqual([]);
	});

	test("are separate when the player has to choose one", () => {
		expect(
			read(
				"In the Fight phase, you can select one of the following: This unit's melee attacks have +1 to hit rolls. Or: Attacks that target this unit have -1 to hit rolls.",
			),
		).toMatchObject([
			{ side: "attack", optional: true },
			{ side: "defence", optional: true },
		]);
	});
});

describe("Damage 0", () => {
	test("is chosen for an allocated attack once its saving throw fails", () => {
		expect(
			read(
				"Twice per battle, after an attack has been allocated to this model, you can change the Damage characteristic of that attack to 0.",
			),
		).toEqual([
			{
				side: "defence",
				effects: [{ type: "zeroUnsavedDamage", value: 2 }],
				single: true,
			},
		]);
		expect(
			read(
				"Once per battle, when an attack is allocated to the bearer, you can change the Damage characteristic to 0.",
			),
		).toEqual([
			{
				side: "defence",
				effects: [{ type: "zeroUnsavedDamage", value: 1 }],
				single: true,
			},
		]);
	});

	test("can be chosen once a saving throw fails", () => {
		expect(
			read(
				"Once per battle, after a saving throw is failed for this unit, you can change the Damage characteristic of that attack to 0.",
			),
		).toEqual([
			{ side: "defence", effects: [{ type: "zeroUnsavedDamage", value: 1 }] },
		]);
	});

	test("can be for the first attack whose saving throw fails", () => {
		expect(
			read(
				"Once per turn, the first time a saving throw is failed for a model in the bearer's unit, change the Damage characteristic of that attack to 0.",
			),
		).toEqual([
			{
				side: "defence",
				effects: [{ type: "zeroFirstUnsavedDamage", value: 1 }],
			},
		]);
	});
});

describe("characteristics", () => {
	test("of the weapons that a unit is equipped with", () => {
		expect(
			read(
				"Improve the Armour Penetration characteristic of melee weapons equipped by models in this unit by 1.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "ap", value: 1, when: { attack: "melee" } }],
			},
		]);
	});

	test("of the weapons of one model", () => {
		expect(
			read(
				"Add 1 to the Attacks and Strength characteristics of the bearer's melee weapons.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{ type: "attacks", value: 1, when: { attack: "melee" } },
					{ type: "strength", value: 1, when: { attack: "melee" } },
				],
				single: true,
			},
		]);
	});

	test("of psychic weapons", () => {
		expect(
			read(
				"Improve the Strength characteristic of Psychic weapons equipped by models in this unit by 2.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "strength", value: 2, when: { psychic: true } }],
			},
		]);
	});

	test("count Ballistic Skill and Weapon Skill once", () => {
		expect(
			read(
				"Improve the Ballistic Skill and Weapon Skill characteristics of ranged and melee weapons equipped by models in this unit by 1.",
			),
		).toEqual([{ side: "attack", effects: [{ type: "skill", value: 1 }] }]);
	});

	test("of the models in a unit", () => {
		expect(
			read("Add 1 to the Toughness characteristic of models in this unit."),
		).toEqual([
			{ side: "defence", effects: [{ type: "toughness", value: 1 }] },
		]);
	});
});

test.each([
	"This unit can re-roll charge rolls.",
	"While a friendly unit is within 6\" of this model, that unit's attacks have +1 to hit rolls.",
	"Select one enemy unit hit by attacks that had the [PSYCHIC] ability. That unit suffers D3 mortal wounds.",
])(
	"ignores rules that don't change the unit's own fights: %s",
	(description) => {
		expect(read(description)).toEqual([]);
	},
);
