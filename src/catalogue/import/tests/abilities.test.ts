import { describe, expect, test } from "@jest/globals";
import type { Effect, LimitedRoll } from "@/simulation/effects";
import { readAbility } from "../abilities";
import type { Characteristics } from "../phrases";

/** What the datasheet of a Space Marine has, which rules that set a characteristic are compared with. */
const OWN: Characteristics = {
	wounds: 3,
	save: 4,
	skill: { ranged: 4, melee: 3 },
	ap: { ranged: 0, melee: 1 },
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

	test("of a list that starts with what doesn't change a fight", () => {
		expect(read("This model has: +1 OC and Ld. Feel No Pain 5+.")).toEqual([
			{
				side: "defence",
				effects: [{ type: "feelNoPain", value: 5 }],
				single: true,
			},
		]);
	});

	test("of the Stealth ability, which gives the benefit of cover against ranged attacks", () => {
		expect(read("The bearer has the Stealth ability.")).toEqual([
			{
				side: "defence",
				effects: [{ type: "cover", when: { attack: "ranged" } }],
				single: true,
			},
		]);
		expect(read("This unit has Stealth.")).toEqual([
			{
				side: "defence",
				effects: [{ type: "cover", when: { attack: "ranged" } }],
			},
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
				'The bearer has a 3+ Save characteristic and a Move characteristic of 8".',
				OWN,
			),
		).toEqual([
			{ side: "defence", effects: [{ type: "save", value: 1 }], single: true },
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
					{ type: "ap", value: 1, when: { attack: "melee" } },
					{ type: "keyword", value: "LETHAL HITS", when: { attack: "melee" } },
				],
				single: true,
			},
		]);
	});

	test("aren't known without the datasheet", () => {
		expect(read("This model has a Wounds characteristic of 4.")).toEqual([]);
	});

	test("for other units aren't compared with the datasheet's own", () => {
		expect(
			read(
				"While this model is leading a unit, models in that unit have a Save characteristic of 2+.",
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
	test("are what the unit's ranged attacks ignore", () => {
		expect(
			read(
				'In your Shooting phase, you can select one visible enemy unit within 18" of this unit. That enemy unit cannot have the benefit of cover.',
				OWN,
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
				],
			},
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

test("only affect the weapon of one model that the rule names", () => {
	expect(
		read(
			"Attacks made with this model's Kustom Krumpa weapon can re-roll hit rolls and wound rolls.",
		),
	).toEqual([
		{
			side: "attack",
			effects: [
				{ type: "rerollHits", value: "failed" },
				{ type: "rerollWounds", value: "failed" },
			],
			single: true,
			weapon: "kustom krumpa",
		},
	]);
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
