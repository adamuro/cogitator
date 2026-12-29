import { describe, expect, test } from "@jest/globals";
import type { Effect, LimitedRoll } from "@/simulation/effects";
import { readAbility } from "../abilities";
import { getWeaponNames, markWeapons, type OwnWeapons } from "../named-weapons";
import type { Characteristics } from "../phrases";

/** What the datasheet of a Space Marine has, which rules that set a characteristic are compared with. */
const OWN: Characteristics = {
	wounds: 3,
	keywords: ["INFANTRY", "ADEPTUS ASTARTES", "IMPERIUM"],
};

function read(description: string, own?: Characteristics) {
	return readAbility("Ability", description, own).map(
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

	test("protect the characters who are attached to the unit", () => {
		const protect = (value: number) => [
			{
				side: "defence",
				effects: [{ type: "feelNoPain", value }],
				characters: true,
			},
		];

		expect(
			read(
				"While a Character model is leading this unit, that CHARACTER has the Feel No Pain 5+ ability.",
			),
		).toEqual(protect(5));
		expect(
			read(
				"While this model is attached to a unit, other CHARACTER models in this unit have Feel No Pain 4+.",
			),
		).toEqual(protect(4));
		expect(
			read(
				"While this model is leading a unit, other CHARACTER models attached to that unit have Feel No Pain 4+.",
			),
		).toEqual(protect(4));
	});
});

describe("weapons that a rule names", () => {
	const SWORDS: OwnWeapons = [
		{ name: "Aeldari missile launcher", type: "ranged" },
		{ name: "Storm Sabre", type: "melee" },
		{ name: "Bloodletting Axe", type: "melee" },
		{ name: "Close combat weapon", type: "melee" },
	];
	const names = getWeaponNames(
		[
			"Volcano cannon",
			"Kustom krumpa",
			"Exitus rifle",
			"Reaper chain-cleaver - strike",
			"Reaper chain-cleaver - sweep",
			"The Wailing Doom",
			"Thunder hammer",
			"Chainsword",
			...SWORDS.map(({ name }) => name),
		].map((name) => ({ name })),
	);
	const readNamed = (description: string, own: OwnWeapons = []) =>
		read(markWeapons(description, names, own)).map(({ effects, weapon }) => ({
			effects,
			weapon,
		}));

	test("are the only ones that it changes", () => {
		expect(
			read(
				markWeapons(
					"Each time this model makes an attack with its volcano cannon that targets a VEHICLE unit, add 1 to the Wound roll.",
					names,
				),
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "woundRoll", value: 1, when: { target: "VEHICLE" } }],
				single: true,
				weapon: "Volcano cannon",
			},
		]);
		expect(
			readNamed(
				"Attacks made with this model's Kustom Krumpa weapon can re-roll hit rolls and wound rolls.",
			),
		).toEqual([
			{
				effects: [
					{ type: "rerollHits", value: "failed" },
					{ type: "rerollWounds", value: "failed" },
				],
				weapon: "Kustom krumpa",
			},
		]);
	});

	test("can be a profile, with other effects for another one", () => {
		expect(
			readNamed(
				"Add 1 to the Attacks characteristic of this model's Reaper chain-cleaver - strike profile and add 2 to the Attacks characteristic of this model's Reaper chain-cleaver - sweep profile.",
				[{ name: "Reaper chain-cleaver", type: "melee" }],
			),
		).toEqual([
			{
				effects: [{ type: "attacks", value: 1 }],
				weapon: "Reaper chain-cleaver - strike",
			},
			{
				effects: [{ type: "attacks", value: 2 }],
				weapon: "Reaper chain-cleaver - sweep",
			},
		]);
	});

	test("can be what comes before in the rule", () => {
		expect(
			readNamed(
				"When selecting targets for this model's exitus rifle, it can fire a shieldbreaker round. If it does, until the end of the phase, each time this model makes an attack with that weapon, add 1 to the Wound roll.",
			),
		).toEqual([
			{
				effects: [{ type: "woundRoll", value: 1 }],
				weapon: "Exitus rifle",
			},
		]);
	});

	test("can each have something else in a list", () => {
		expect(
			readNamed(
				"This unit's: Thunder hammer weapons have [LETHAL HITS]. Chainsword weapons have +1 A.",
			),
		).toEqual([
			{
				effects: [{ type: "keyword", value: "LETHAL HITS" }],
				weapon: "Thunder hammer",
			},
			{ effects: [{ type: "attacks", value: 1 }], weapon: "Chainsword" },
		]);
	});

	test("can be all of the others that the model fights with", () => {
		expect(
			readNamed(
				"The bearer's Storm Sabre weapon has +1 A. Other melee weapons equipped by the bearer have +1 D.",
				SWORDS,
			)[1],
		).toEqual({
			effects: [{ type: "damage", value: 1, when: { attack: "melee" } }],
			weapon: "Bloodletting Axe/Close combat weapon",
		});
	});

	test("aren't a kind of weapons, whose name a weapon can end with", () => {
		expect(
			readNamed(
				"Ranged weapons equipped by models in this unit have the [LETHAL HITS] ability.",
				SWORDS,
			),
		).toEqual([
			{
				effects: [
					{ type: "keyword", value: "LETHAL HITS", when: { attack: "ranged" } },
				],
				weapon: undefined,
			},
		]);
	});

	test("are known without the article of their name", () => {
		expect(
			readNamed("This model's Wailing Doom has the [LANCE] ability."),
		).toEqual([
			{
				effects: [{ type: "keyword", value: "LANCE" }],
				weapon: "The Wailing Doom",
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
		expect(
			read(
				"At the start of the Fight phase, select one of the following abilities: Each time a model in this unit makes a melee attack, add 1 to the Hit roll. Each time a model in this unit makes a melee attack, add 1 to the Wound roll.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "hitRoll", value: 1, when: { attack: "melee" } }],
				optional: true,
			},
			{
				side: "attack",
				effects: [{ type: "woundRoll", value: 1, when: { attack: "melee" } }],
				optional: true,
			},
		]);
	});

	test("are for the attacks of their phase, unless they last longer", () => {
		const readUntil = (duration: string) =>
			read(
				`Once per battle, at the start of the Fight phase, this model can use this ability. If it does, until ${duration}, this model has a 3+ invulnerable save.`,
			).flatMap(({ effects }) => effects);

		expect(readUntil("the end of the phase")).toEqual([
			{ type: "invulnerable", value: 3, when: { attack: "melee" } },
		]);
		expect(readUntil("the start of your next Command phase")).toEqual([
			{ type: "invulnerable", value: 3 },
		]);
	});

	test("are separate for each circumstance of a sentence", () => {
		expect(
			read(
				"Each time a model in this unit makes an attack, add 1 to the Hit roll if this unit is below its Starting Strength, and add 1 to the Wound roll as well if this unit is Below Half-strength.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "hitRoll", value: 1 }],
				optional: true,
			},
			{
				side: "attack",
				effects: [{ type: "woundRoll", value: 1 }],
				optional: true,
			},
		]);
	});

	test("include everything after the unit can use the ability", () => {
		expect(
			read(
				"Each time this unit is selected to fight, if this unit made a Charge move this turn, it can use this ability. If it does, until the end of the phase: This unit cannot target a unit it was within Engagement Range of at the start of the turn. Improve the Strength and Armour Penetration characteristics of this unit's melee weapons by 1.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{ type: "strength", value: 1, when: { attack: "melee" } },
					{ type: "ap", value: 1, when: { attack: "melee" } },
				],
				optional: true,
			},
		]);
	});
});

describe("attacks", () => {
	test("that the unit makes, as it can say of itself", () => {
		expect(
			read(
				"While this model has 1-4 wounds remaining, each time it makes an attack, subtract 1 from the Hit roll.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "hitRoll", value: -1 }],
				optional: true,
			},
		]);
		expect(
			read(
				"Each time a model in this unit targets an enemy unit with a melee attack, re-roll a Wound roll of 1.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{ type: "rerollWounds", value: "ones", when: { attack: "melee" } },
				],
			},
		]);
	});

	test("that are psychic attacks", () => {
		expect(
			read(
				"Each time this model makes a Psychic Attack, add 1 to the Wound roll.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "woundRoll", value: 1, when: { psychic: true } }],
				single: true,
			},
		]);
	});

	test("that aren't psychic attacks", () => {
		expect(
			read(
				"This model's ranged attacks (excluding [PSYCHIC] attacks) have +1 S.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{
						type: "strength",
						value: 1,
						when: { attack: "ranged", psychic: false },
					},
				],
				single: true,
			},
		]);
	});

	test("with weapons of one kind, which doesn't give the others its ability", () => {
		expect(read("This unit's [TORRENT] weapons have +1 A.")).toEqual([
			{
				side: "attack",
				effects: [{ type: "attacks", value: 1, when: { weapon: "TORRENT" } }],
			},
		]);
		expect(
			read(
				"Add 1 to the Strength characteristic of Melta weapons equipped by models in this unit.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "strength", value: 1, when: { weapon: "MELTA" } }],
			},
		]);
	});

	test("that target units with a keyword", () => {
		expect(
			read(
				"Each time this model makes an attack, re-roll a Hit roll of 1 and, if the target of that attack is a DAEMON unit, re-roll a Wound roll of 1 as well.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{ type: "rerollHits", value: "ones" },
					{ type: "rerollWounds", value: "ones", when: { target: "DAEMON" } },
				],
				single: true,
			},
		]);
	});

	test("with the bearer's weapons, even with a misprint", () => {
		expect(
			read(
				"Improve the Armour Penetration and Damage characteristics of the bearers melee weapons by 1.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{ type: "ap", value: 1, when: { attack: "melee" } },
					{ type: "damage", value: 1, when: { attack: "melee" } },
				],
				single: true,
			},
		]);
	});

	test("with weapons that models are equipped with, whichever the rule names first", () => {
		expect(
			read(
				"Ranged weapons models in this unit are equipped with have the [INDIRECT FIRE] ability.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{
						type: "keyword",
						value: "INDIRECT FIRE",
						when: { attack: "ranged" },
					},
				],
			},
		]);
	});

	test("with the weapons of the model that uses the ability", () => {
		expect(
			read(
				"Once per turn, one model with this ability can use it. If it does, until the end of the phase, ranged weapons equipped by that model have the [LETHAL HITS] ability.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{ type: "keyword", value: "LETHAL HITS", when: { attack: "ranged" } },
				],
				single: true,
				optional: true,
			},
		]);
	});

	test("against the unit that a character leads, whichever it is", () => {
		expect(
			read(
				"While the bearer is leading an Aspect Warriors unit, each time a ranged attack targets that unit, subtract 1 from the Wound roll.",
			),
		).toEqual([
			{
				side: "defence",
				effects: [{ type: "woundRoll", value: -1, when: { attack: "ranged" } }],
				leading: true,
			},
		]);
	});
});

describe("Damage 0", () => {
	test("is chosen for any allocated attack, which can be a Devastating Wound", () => {
		expect(
			read(
				"Twice per battle, after an attack has been allocated to this model, you can change the Damage characteristic of that attack to 0.",
			),
		).toEqual([
			{
				side: "defence",
				effects: [{ type: "zeroDamage", value: 2 }],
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
				effects: [{ type: "zeroDamage", value: 1 }],
				single: true,
			},
		]);
	});

	test.each([
		"Once per battle, after a saving throw is failed for this unit, you can change the Damage characteristic of that attack to 0.",
		"The bearer has the Stealth ability. In addition, once per battle, after you make a saving throw for the bearer, you can change the Damage characteristic of that attack to 0.",
	])("can need a saving throw that failed: %s", (description) => {
		expect(read(description)).toContainEqual(
			expect.objectContaining({
				side: "defence",
				effects: [{ type: "zeroUnsavedDamage", value: 1 }],
			}),
		);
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

describe("re-rolls", () => {
	test("can be of rolls of 1 and 2", () => {
		for (const roll of ["1 and 2", "1-2"]) {
			expect(
				read(`This unit's attacks can re-roll wound rolls of ${roll}.`),
			).toEqual([
				{
					side: "attack",
					effects: [{ type: "rerollWounds", value: "onesAndTwos" }],
				},
			]);
		}
	});
});

describe("rolls that a rule changes altogether", () => {
	test.each([
		[
			"Each time a model in this unit makes a melee attack, a successful Hit roll scores a Critical Hit.",
			{
				side: "attack",
				effects: [{ type: "onlyCriticalHits", when: { attack: "melee" } }],
			},
		],
		[
			"Each time this model makes an attack, each successful unmodified Wound roll is a Critical Wound.",
			{
				side: "attack",
				effects: [{ type: "onlyCriticalWounds" }],
				single: true,
			},
		],
		[
			"This unit can re-roll rolls to determine the A of a weapon.",
			{
				side: "attack",
				effects: [{ type: "rerollAttacks", value: "failed" }],
			},
		],
		[
			"Each time an attack is allocated to this model, halve the Damage characteristic of that attack.",
			{
				side: "defence",
				effects: [{ type: "halfDamage" }],
				single: true,
			},
		],
	])("are read from %s", (description, ability) => {
		expect(read(description)).toEqual([ability]);
	});
});

describe("limited re-rolls", () => {
	const reroll = (...rolls: LimitedRoll[]): Effect => ({
		type: "limitedReroll",
		value: 1,
		rolls,
	});

	test("are one for each roll", () => {
		expect(
			read(
				"Each time this model is selected to shoot or fight, you can re-roll one Hit roll and you can re-roll one Wound roll.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [reroll("hit"), reroll("wound")],
				single: true,
			},
		]);
		expect(
			read(
				"Each time this model is selected to shoot, you can re-roll one Hit roll, you can re-roll one Wound roll and you can re-roll one Damage roll when resolving its attacks.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [reroll("hit"), reroll("wound"), reroll("damage")].map(
					(effect) => ({ ...effect, when: { attack: "ranged" } }),
				),
				single: true,
			},
		]);
	});

	test("are one for either roll when the rule says or", () => {
		expect(
			read(
				"Each time this unit is selected to shoot, you can re-roll one Hit roll or you can re-roll one Wound roll when resolving those attacks.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ ...reroll("hit", "wound"), when: { attack: "ranged" } }],
			},
		]);
		// Rolls that aren't part of a fight, such as Charge rolls, are left out.
		expect(
			read(
				"This unit's attacks can re-roll one Hit roll, one Wound roll or one Charge roll.",
			),
		).toEqual([{ side: "attack", effects: [reroll("hit", "wound")] }]);
	});

	test("are one for each side if saving throws are among the rolls", () => {
		const shared = { single: true, optional: true };
		expect(
			read(
				"Once per turn, you can re-roll one Hit roll, one Wound roll or one saving throw made for the bearer.",
			),
		).toEqual([
			{ ...shared, side: "attack", effects: [reroll("hit", "wound")] },
			{ ...shared, side: "defence", effects: [reroll("save")] },
		]);
	});

	test("can be listed in sentences of their own", () => {
		expect(
			read(
				"This unit's ranged attacks that target a MONSTER or VEHICLE unit can: Re-roll one hit roll. Re-roll one wound roll.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [reroll("hit"), reroll("wound")].map((effect) => ({
					...effect,
					when: { attack: "ranged", target: "MONSTER/VEHICLE" },
				})),
			},
		]);
	});
});

describe("rolls changed to a 6", () => {
	const change = (...rolls: LimitedRoll[]): Effect => ({
		type: "changeToSix",
		value: 1,
		rolls,
	});

	test("are one for any of the rolls that the rule lists", () => {
		expect(
			read(
				"Once per phase, you can change the result of one Hit roll or one Damage roll made for this unit to an unmodified 6.",
			),
		).toEqual([{ side: "attack", effects: [change("hit", "damage")] }]);
		expect(
			read(
				"While this model is leading a unit, once per turn, you can change the result of one Wound roll made for a model in that unit (excluding Support Weapon models) to an unmodified 6.",
			),
		).toEqual([{ side: "attack", effects: [change("wound")], leading: true }]);
	});

	test.each([
		"Once per turn, you can change the result of one Hit roll, one Wound roll or one saving throw made for this model to an unmodified 6.",
		"After a Hit roll, a Wound roll or a saving throw is made for this model, you can change the result of that roll to an unmodified 6.",
	])("are one for each side if saving throws are among them: %s", (rule) => {
		expect(read(rule)).toEqual([
			{ side: "attack", effects: [change("hit", "wound")], single: true },
			{ side: "defence", effects: [change("save")], single: true },
		]);
	});

	test("are an option if they depend on something that only the player knows", () => {
		const optional = { optional: true };
		expect(
			read(
				"Just after making a Hit roll, a Wound roll or a saving throw for a model in this unit, if the moon is up, it can use this ability. If it does, treat the result as an unmodified roll of 6 instead.",
			),
		).toEqual([
			{ ...optional, side: "attack", effects: [change("hit", "wound")] },
			{ ...optional, side: "defence", effects: [change("save")] },
		]);
	});

	test.each([
		["a model in this unit (excluding CHARACTER models)", 1],
		["a Sergeant or Astartes model in this unit", 1],
		// Only one of the models might have that name, or one that leads them.
		["a Captain model in this unit", 0],
	])("are only for the datasheet's own models: %s", (models, count) => {
		const own = { side: "attack", effects: [change("hit")], single: true };
		expect(
			read(
				`You can change the result of one Hit roll made for ${models} to an unmodified 6.`,
				OWN,
			),
		).toEqual(Array.from({ length: count }, () => own));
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

	test("of two that change by different amounts", () => {
		expect(
			read(
				"Add 3 to the Strength and add 1 to the Attacks characteristics of the bearer's melee weapons.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{ type: "strength", value: 3, when: { attack: "melee" } },
					{ type: "attacks", value: 1, when: { attack: "melee" } },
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

	test("of the models in a unit that improve", () => {
		const improve = (characteristic: string) =>
			read(
				`Improve the ${characteristic} characteristic of models in this unit by 1.`,
			);

		expect(improve("Toughness")).toEqual([
			{ side: "defence", effects: [{ type: "toughness", value: 1 }] },
		]);
		// Weapons have the skills, and only those of one type use each of them.
		expect(improve("Weapon Skill")).toEqual([
			{
				side: "attack",
				effects: [{ type: "skill", value: 1, when: { attack: "melee" } }],
			},
		]);
		expect(improve("Ballistic Skill")).toEqual([
			{
				side: "attack",
				effects: [{ type: "skill", value: 1, when: { attack: "ranged" } }],
			},
		]);
	});

	test("of the model that has the wargear", () => {
		expect(read("Add 1 to the bearer's Wounds characteristic.")).toEqual([
			{
				side: "defence",
				effects: [{ type: "wounds", value: 1 }],
				single: true,
			},
		]);
	});

	test("but not the wounds that a model has left", () => {
		expect(
			read(
				"While this model has 1-8 wounds remaining, each time this model makes an attack, subtract 1 from the Hit roll.",
			).flatMap(({ effects }) => effects),
		).toEqual([{ type: "hitRoll", value: -1 }]);
	});
});

describe("short wordings", () => {
	test("of extra wounds", () => {
		expect(read("This model has +1 W .")).toEqual([
			{
				side: "defence",
				effects: [{ type: "wounds", value: 1 }],
				single: true,
			},
		]);
	});

	test("of invulnerable saves", () => {
		expect(read("This model has a 4+ InSv.")).toEqual([
			{
				side: "defence",
				effects: [{ type: "invulnerable", value: 4 }],
				single: true,
			},
		]);
		expect(read("This unit has 4+ InSv against ranged attacks.")).toEqual([
			{
				side: "defence",
				effects: [
					{ type: "invulnerable", value: 4, when: { attack: "ranged" } },
				],
			},
		]);
		expect(
			read("Models in this unit: Have 5+ InSv. Do not have SMOKE ."),
		).toEqual([
			{ side: "defence", effects: [{ type: "invulnerable", value: 5 }] },
		]);
	});

	test.each([
		"This model has: +1 OC and Ld. Feel No Pain 5+.",
		"This model has: 3 OC. 6+ Ld. Feel No Pain 5+.",
		'This model has a Move characteristic of 8" and Feel No Pain 5+.',
		"This model has: Infiltrators. Feel No Pain 5+.",
	])(
		"of a list that starts with what doesn't change a fight: %s",
		(description) => {
			expect(read(description)).toEqual([
				{
					side: "defence",
					effects: [{ type: "feelNoPain", value: 5 }],
					single: true,
				},
			]);
		},
	);

	test("of the Stealth ability, which is more than the benefit of cover", () => {
		const stealth = { type: "stealth", when: { attack: "ranged" } };
		const cover = { type: "cover", when: { attack: "ranged" } };

		expect(read("The bearer has the Stealth ability.")).toEqual([
			{ side: "defence", effects: [stealth], single: true },
		]);
		expect(read("This unit has Stealth.")).toEqual([
			{ side: "defence", effects: [stealth] },
		]);
		expect(
			read(
				"Models in this unit have the Benefit of Cover and the Stealth ability.",
			),
		).toEqual([
			{ side: "defence", effects: expect.arrayContaining([stealth, cover]) },
		]);
		expect(
			read("Select one Stealth, Ghostkeel or Commander Shadowsun unit."),
		).toEqual([]);
	});
});

describe("characteristics that are set", () => {
	test("change the datasheet's own by the difference", () => {
		expect(read("This model has a Wounds characteristic of 4.", OWN)).toEqual([
			{
				side: "defence",
				effects: [{ type: "wounds", value: 1 }],
				single: true,
			},
		]);
		expect(
			read(
				"The bearer's melee weapons have an Armour Penetration characteristic of -2 and the [LETHAL HITS] ability.",
				OWN,
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{ type: "newAp", value: 2, when: { attack: "melee" } },
					{ type: "keyword", value: "LETHAL HITS", when: { attack: "melee" } },
				],
				single: true,
			},
		]);
		expect(
			read(
				"Triple the Attacks and Strength characteristics of this model's weapons.",
				{ attacks: 2, strength: 4 },
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{ type: "attacks", value: 4 },
					{ type: "strength", value: 8 },
				],
				single: true,
			},
		]);
	});

	test("aren't known without the datasheet", () => {
		expect(read("This model has a Wounds characteristic of 4.")).toEqual([]);
	});

	test("take the place of a skill", () => {
		const effects = [
			{ type: "newSkill", value: 3, when: { attack: "ranged" } },
		];

		expect(
			read(
				"The bearer's ranged weapons have a Ballistic Skill characteristic of 3+.",
			),
		).toEqual([{ side: "attack", effects, single: true }]);
		expect(
			read(
				"Ranged weapons equipped by models in this unit have a Ballistic Skill characteristic of 3+.",
			),
		).toEqual([{ side: "attack", effects }]);
	});

	test("replace a Save, whatever the datasheet's own is", () => {
		const armour = [
			{
				side: "defence",
				effects: [{ type: "newSave", value: 3 }],
				single: true,
			},
		];

		expect(
			read(
				'The bearer has a 3+ Save characteristic and a Move characteristic of 8".',
				OWN,
			),
		).toEqual(armour);
		expect(read("The bearer has a Save characteristic of 3+.")).toEqual(armour);
		expect(read("This model has 3+ Sv.")).toEqual(armour);
	});

	test("for other units aren't compared with the datasheet's own", () => {
		expect(
			read(
				"While this model is leading a unit, models in that unit have a Wounds characteristic of 2.",
				OWN,
			),
		).toEqual([]);
	});
});

describe("rules for friendly units nearby", () => {
	test("apply to the unit itself if it's one of them", () => {
		const aura = (keyword: string) =>
			`While a friendly ${keyword} unit is within 6" of this model, models in that unit have the Feel No Pain 5+ ability.`;

		expect(read(aura("ADEPTUS ASTARTES"), OWN)).toEqual([
			{ side: "defence", effects: [{ type: "feelNoPain", value: 5 }] },
		]);
		expect(read(aura("NECRONS"), OWN)).toEqual([]);
	});

	test("are optional if the player selects a unit for them", () => {
		expect(
			read(
				'At the start of your Shooting phase, select one friendly ADEPTUS ASTARTES unit within 6" of this model. Until the end of the phase, ranged weapons equipped by models in that unit have the [LETHAL HITS] ability.',
				OWN,
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{ type: "keyword", value: "LETHAL HITS", when: { attack: "ranged" } },
				],
				optional: true,
			},
		]);
	});

	test("can be for one of several kinds of units, without some of them", () => {
		const read5 = (friendly: string, keywords: string[]) =>
			read(
				`While a friendly ${friendly} is within 6" of this model, models in that unit have a 5+ invulnerable save.`,
				{ keywords },
			);
		const marines = ["INFANTRY", "HERETIC ASTARTES"];
		const save = [
			{ side: "defence", effects: [{ type: "invulnerable", value: 5 }] },
		];

		expect(
			read5("Heretic Astartes Infantry or Heretic Astartes Mounted unit", [
				"MOUNTED",
				"HERETIC ASTARTES",
			]),
		).toEqual(save);
		expect(
			read5("HERETIC ASTARTES unit (excluding DAMNED units)", marines),
		).toEqual(save);
		expect(
			read5("HERETIC ASTARTES unit (excluding DAMNED units)", [
				...marines,
				"DAMNED",
			]),
		).toEqual([]);
	});

	test("can shroud them, which hides them from enemies that aren't near", () => {
		const shroud = (keyword: string) =>
			`While a friendly ${keyword} unit is within 3" of this unit, that unit is shrouded: Friendly shrouded units more than 9" from an enemy unit have Stealth.`;

		expect(read(shroud("ADEPTUS ASTARTES"), OWN)).toEqual([
			{
				side: "defence",
				effects: [{ type: "stealth", when: { attack: "ranged" } }],
				optional: true,
			},
		]);
		expect(read(shroud("NECRONS"), OWN)).toEqual([]);
	});

	test("can be for the attacks against an enemy unit that the player selects", () => {
		expect(
			read(
				'In your Shooting phase, select one enemy unit within 18" of this model. Until the end of the phase, each time a friendly ADEPTUS ASTARTES model makes an attack that targets that unit, re-roll a Wound roll of 1.',
				OWN,
			),
		).toMatchObject([
			{ side: "attack", effects: [{ type: "rerollWounds", value: "ones" }] },
		]);
	});

	test("can be for anyone's attacks against such a unit, unless this one has shot", () => {
		const rule =
			"select one visible enemy unit. Ranged attacks that target that enemy unit have [LETHAL HITS].";

		expect(read(`In your Shooting phase, ${rule}`, OWN)).toEqual([
			{
				side: "attack",
				effects: [
					{ type: "keyword", value: "LETHAL HITS", when: { attack: "ranged" } },
				],
				optional: true,
			},
		]);
		expect(read(`After this unit has shot, ${rule}`, OWN)).toEqual([]);
	});
});

describe("rules for enemy units", () => {
	const minusOne = { type: "hitRoll", value: -1 };

	test.each([
		'While an enemy unit (excluding MONSTERS and VEHICLES) is within 3" of this unit, each time a model in that unit makes an attack, subtract 1 from the Hit roll.',
		"In your Shooting phase, after this unit has shot, select one enemy INFANTRY unit hit by one or more of those attacks. Until the start of your next turn, that enemy unit is suppressed. While a unit is suppressed, each time a model in that unit makes an attack, subtract 1 from the Hit roll.",
	])("that attack this unit are an option of the defender: %s", (text) => {
		expect(read(text, OWN)).toEqual([
			{ side: "defence", effects: [minusOne], optional: true },
		]);
	});

	test("that this unit attacks count for its attacks", () => {
		expect(
			read(
				'While an enemy unit is within 6" of this model, subtract 1 from the Toughness characteristic of models in that unit.',
				OWN,
			),
		).toMatchObject([
			{ side: "attack", effects: [{ type: "targetToughness", value: -1 }] },
		]);
	});
});

describe("rules of a unit or model that the text calls it", () => {
	test("are about the last one that it has named", () => {
		const effects = [
			{
				type: "keyword",
				value: "DEVASTATING WOUNDS",
				when: { situation: "charged", attack: "melee" },
			},
		];

		expect(
			read(
				"Each time this model makes a Charge move, until the end of the turn, its melee weapons have the [DEVASTATING WOUNDS] ability.",
			),
		).toEqual([{ side: "attack", effects, single: true }]);
		expect(
			read(
				"Each time this unit makes a Charge move, until the end of the turn, its melee weapons have the [DEVASTATING WOUNDS] ability.",
			),
		).toEqual([{ side: "attack", effects }]);
	});

	test("can be the datasheet's own models, by their keyword", () => {
		expect(
			read(
				"Add 1 to the Damage characteristic of melee weapons equipped by PALADIN SQUAD models in this unit.",
				{ keywords: ["INFANTRY", "PALADIN SQUAD"] },
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "damage", value: 1, when: { attack: "melee" } }],
				single: true,
			},
		]);
	});
});

describe("critical wounds", () => {
	test("can be all that a rule is for", () => {
		const when = { criticalWound: true };

		expect(
			read(
				"Each time a model in this unit makes an attack, on a Critical Wound, that attack has the [PRECISION] ability.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "keyword", value: "PRECISION", when }],
			},
		]);
		expect(
			read(
				"Each time this model makes a ranged attack, on a Critical Wound, that attack has an Armour Penetration characteristic of -3.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{ type: "newAp", value: 3, when: { ...when, attack: "ranged" } },
				],
				single: true,
			},
		]);
	});

	test("don't limit what comes before them in the sentence", () => {
		expect(
			read(
				"Ranged weapons equipped by models in this unit have the [IGNORES COVER] ability and each time a model in this unit makes an attack, on a Critical Wound, improve the Armour Penetration characteristic of that attack by 1.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [
					{
						type: "keyword",
						value: "IGNORES COVER",
						when: { attack: "ranged" },
					},
					{ type: "ap", value: 1, when: { criticalWound: true } },
				],
			},
		]);
	});

	test("aren't critical hits, which no rule can be limited to", () => {
		expect(
			read(
				"Each time a model in this unit makes an attack, on a Critical Hit, that attack has the [PRECISION] ability.",
			),
		).toEqual([]);
	});
});

describe("snap shooting", () => {
	const hits = (value: number) => [{ type: "snapHits", value }];

	test("can hit on more than a 6, or more still if the player knows why", () => {
		expect(
			read(
				'Each time you target this unit with the Fire Overwatch Stratagem, while resolving that Stratagem, hits are scored on unmodified Hit rolls of 5+, or on unmodified Hit rolls of 4+ instead if this unit is within 6" of one or more friendly Platoon units.',
			),
		).toEqual([
			{ side: "attack", effects: hits(5) },
			{ side: "attack", effects: hits(4), optional: true },
		]);
	});
});

describe("hazard rolls", () => {
	test("can be better, or re-rolled", () => {
		expect(
			read("This unit has +1 to hazard rolls made for its weapons."),
		).toEqual([
			{ side: "attack", effects: [{ type: "hazardRoll", value: 1 }] },
		]);
		expect(
			read(
				"Each time a Hazardous test is taken for this unit, you can re-roll the result.",
			),
		).toEqual([{ side: "attack", effects: [{ type: "rerollHazards" }] }]);
	});
});

describe("shooting while engaged", () => {
	test("can be without the penalty", () => {
		expect(
			read(
				"This model does not suffer the penalty to its Hit rolls for making ranged attacks while enemy units are within Engagement Range of it.",
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "noEngagedPenalty", when: { attack: "ranged" } }],
				single: true,
			},
		]);
	});

	test("can be with a Blast weapon that the rule names", () => {
		expect(
			read(
				markWeapons(
					"When making ranged attacks with its demolisher cannon, this model can target enemy units within Engagement Range of it (provided no other friendly units are also within Engagement Range of that enemy unit). In addition, when making ranged attacks, this model does not suffer the penalty to its Hit rolls for being within Engagement Range of one or more enemy units.",
					getWeaponNames([{ name: "Demolisher cannon" }]),
					[],
				),
			),
		).toEqual([
			{
				side: "attack",
				effects: [{ type: "engagedBlast", when: { attack: "ranged" } }],
				single: true,
				weapon: "Demolisher cannon",
			},
			{
				side: "attack",
				effects: [{ type: "noEngagedPenalty", when: { attack: "ranged" } }],
				single: true,
			},
		]);
	});
});

describe("modifiers that attacks can ignore", () => {
	const hit = { type: "ignoreHitModifiers" };
	const skill = { type: "ignoreSkillModifiers" };
	const wound = { type: "ignoreWoundModifiers" };

	test.each([
		[
			"This unit's attacks can ignore modifiers to: BS/WS. Hit rolls.",
			[hit, skill],
		],
		[
			"This unit's attacks can ignore modifiers to: BS. WS. Hit rolls and wound rolls.",
			[hit, skill, wound],
		],
		[
			"Each time a model in this unit makes an attack, you can ignore any or all modifiers to that attack's Ballistic Skill or Weapon Skill characteristics and/or any or all modifiers to the Hit roll.",
			[hit, skill],
		],
		[
			"Each time this unit makes an attack, you can ignore any or all modifiers to the Hit roll.",
			[hit],
		],
	])("are read from %s", (description, effects) => {
		expect(read(description)).toEqual([{ side: "attack", effects }]);
	});
});

describe("targets without the benefit of cover", () => {
	test.each([
		'In your Shooting phase, you can select one visible enemy unit within 18" of this unit. That enemy unit cannot have the benefit of cover.',
		"Each time this model ends a Normal move, you can select one enemy unit it moved over during that move. Until the end of the turn, models in that unit cannot have the Benefit of Cover.",
	])("are those of the unit's ranged attacks: %s", (description) => {
		expect(read(description, OWN)).toEqual([
			expect.objectContaining({
				side: "attack",
				effects: [{ type: "noCover", when: { attack: "ranged" } }],
			}),
		]);
	});

	test("only count before the unit shoots", () => {
		expect(
			read(
				"In your Shooting phase, after this unit has shot, select one enemy unit hit by those attacks. Until the end of the phase, that unit cannot have the benefit of cover.",
				OWN,
			),
		).toEqual([]);
	});
});

test("protect the unit of the model that has the wargear", () => {
	expect(
		read(
			"Each time a model makes a ranged attack that targets the bearer's unit, subtract 1 from the Wound roll.",
		),
	).toEqual([
		{
			side: "defence",
			effects: [{ type: "woundRoll", value: -1, when: { attack: "ranged" } }],
		},
	]);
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
