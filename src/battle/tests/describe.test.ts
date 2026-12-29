import { describe, expect, it } from "@jest/globals";
import type { ListedAbility } from "@/catalogue/types";
import type { Effect } from "@/simulation/effects";
import {
	describeAbilities,
	describeAbility,
	describeEffect,
	describeEffects,
	sortListedAbilities,
} from "../describe";

const CRITICAL = { criticalWound: true } as const;

it.each<[string, Effect]>([
	["+1 to hit", { type: "hitRoll", value: 1 }],
	["+1 BS/WS", { type: "skill", value: 1 }],
	["+1 BS", { type: "skill", value: 1, when: { attack: "ranged" } }],
	[
		"+1 WS after charging",
		{
			type: "skill",
			value: 1,
			when: { attack: "melee", situation: "charged" },
		},
	],
	["Ignore negative BS/WS modifiers", { type: "ignoreSkillModifiers" }],
	[
		"-1 damage when shooting",
		{ type: "damage", value: -1, when: { attack: "ranged" } },
	],
	["Re-roll wound rolls of 1", { type: "rerollWounds", value: "ones" }],
	[
		"Re-roll wound rolls of 1 and 2",
		{ type: "rerollWounds", value: "onesAndTwos" },
	],
	[
		"+1 attacks with Torrent weapons",
		{ type: "attacks", value: 1, when: { weapon: "TORRENT" } },
	],
	[
		"+1 strength when shooting except psychic attacks",
		{
			type: "strength",
			value: 1,
			when: { attack: "ranged", psychic: false },
		},
	],
	[
		"Sustained Hits D3 in melee",
		{ type: "keyword", value: "SUSTAINED HITS D3", when: { attack: "melee" } },
	],
	[
		"+1 to wound except against Monster/Vehicle",
		{ type: "woundRoll", value: 1, when: { target: "NON-MONSTER/VEHICLE" } },
	],
	["Benefit of cover", { type: "cover", when: { attack: "ranged" } }],
	["Stealth", { type: "stealth", when: { attack: "ranged" } }],
	["Target has no cover", { type: "noCover", when: { attack: "ranged" } }],
	["One save roll of 6", { type: "substituteSave", value: 6 }],
	["Damage 0 for 1 attack", { type: "zeroDamage", value: 1 }],
	["Damage 0 for 2 attacks", { type: "zeroDamage", value: 2 }],
	["Damage 0 for 1 failed save", { type: "zeroUnsavedDamage", value: 1 }],
	["Damage 0 for 2 failed saves", { type: "zeroUnsavedDamage", value: 2 }],
	[
		"Damage 0 for the first failed save",
		{ type: "zeroFirstUnsavedDamage", value: 1 },
	],
	["Re-roll one hit roll", { type: "limitedReroll", value: 1, rolls: ["hit"] }],
	[
		"Re-roll one hit or wound roll when shooting",
		{
			type: "limitedReroll",
			value: 1,
			rolls: ["hit", "wound"],
			when: { attack: "ranged" },
		},
	],
	[
		"Re-roll 4 hit, wound or damage rolls",
		{ type: "limitedReroll", value: 4, rolls: ["hit", "wound", "damage"] },
	],
	[
		"Re-roll one roll of any kind",
		{
			type: "limitedReroll",
			value: 1,
			rolls: ["attacks", "hit", "wound", "damage"],
		},
	],
	[
		"Re-roll one save roll",
		{ type: "limitedReroll", value: 1, rolls: ["save"] },
	],
	[
		"Change one hit, wound or damage roll to a 6",
		{ type: "changeToSix", value: 1, rolls: ["hit", "wound", "damage"] },
	],
	[
		"Change two save rolls to 6s in melee",
		{
			type: "changeToSix",
			value: 2,
			rolls: ["save"],
			when: { attack: "melee" },
		},
	],
	[
		"Re-roll invulnerable save rolls of 1",
		{ type: "rerollInvulnerableSaves", value: "ones" },
	],
	["AP-3 on critical wounds", { type: "newAp", value: 3, when: CRITICAL }],
	[
		"Precision on critical wounds in melee",
		{
			type: "keyword",
			value: "PRECISION",
			when: { ...CRITICAL, attack: "melee" },
		},
	],
	["No Blast", { type: "lostKeyword", value: "BLAST" }],
	["+1 to hazard rolls", { type: "hazardRoll", value: 1 }],
	["Re-roll hazard rolls", { type: "rerollHazards" }],
])("describes %s", (description, effect) => {
	expect(describeEffect(effect)).toBe(description);
});

it("describes the dice for mortal wounds, and what they do to the unit itself", () => {
	const describeDice = (
		effect: Partial<Extract<Effect, { type: "mortalWounds" }>>,
	) => describeEffect({ type: "mortalWounds", value: 4, dice: 6, ...effect });

	expect(describeDice({})).toBe("6D6, a mortal wound for each 4+");
	expect(describeDice({ dice: "models", value: 2, max: 6 })).toBe(
		"1D6 per model, a mortal wound for each 2+ (up to 6)",
	);
	expect(describeDice({ dice: 12, value: 5, max: 6, backfire: 1 })).toBe(
		"12D6, a mortal wound for each 5+ (up to 6), and one to this unit for each 1",
	);
	expect(describeDice({ when: { target: "MONSTER/VEHICLE" } })).toBe(
		"6D6, a mortal wound for each 4+ against Monster/Vehicle",
	);
});

it("describes what a single dice inflicts", () => {
	const describeDice = (
		effect: Partial<Extract<Effect, { type: "mortalWounds" }>>,
	) => describeEffect({ type: "mortalWounds", value: 2, dice: 1, ...effect });
	const more = [{ value: 6, wounds: "D3+3" }];

	expect(describeDice({})).toBe("A mortal wound on 2+");
	expect(describeDice({ value: 1, wounds: "2D3" })).toBe("2D3 mortal wounds");
	expect(describeDice({ wounds: "D3", more })).toBe(
		"D3 mortal wounds on 2+, D3+3 on 6+",
	);
	expect(describeDice({ wounds: "D6", backfire: 6, ownWounds: "3D3" })).toBe(
		"D6 mortal wounds on 2+, and 3D3 to this unit",
	);
	expect(
		describeDice({ when: { attack: "melee", situation: "charged" } }),
	).toBe("A mortal wound on 2+ after charging");
});

it("describes what's only for one weapon, or for all but some", () => {
	const when = { attack: "melee" } as const;
	const stomp = (weapon: string, value: number) => ({
		effects: [
			{ type: "newAttacks" as const, value, when },
			{ type: "ap" as const, value: 1, when },
		],
		weapon,
	});

	expect(describeAbility(stomp("Titanic feet", 12))).toBe(
		"12 attacks, +1 AP with titanic feet",
	);
	expect(
		describeAbilities([
			stomp("Titanic feet", 12),
			{ effects: [{ type: "hitRoll", value: 1 }] },
		]),
	).toBe("+1 to hit, 12 attacks, +1 AP with titanic feet");
	expect(
		describeAbility({
			effects: [{ type: "skill", value: 1, when }],
			weapon: "Titanic feet",
		}),
	).toBe("+1 WS with titanic feet");
	expect(
		describeEffect({
			type: "keyword",
			value: "HAZARDOUS",
			when: { weapon: "NON-ONE SHOT" },
		}),
	).toBe("Hazardous except with One Shot weapons");
	expect(
		describeEffect({ type: "newSkill", value: 3, when: { attack: "ranged" } }),
	).toBe("BS 3+");
});

it("describes what's only for several weapons, or for attached characters", () => {
	expect(
		describeAbility({
			effects: [{ type: "newAp", value: 3, when: { attack: "melee" } }],
			weapon: "Power fist/Thunder hammer/Chainfist",
		}),
	).toBe("AP-3 with power fist, thunder hammer and chainfist");
	expect(
		describeAbility({
			effects: [{ type: "feelNoPain", value: 5 }],
			characters: true,
		}),
	).toBe("Feel No Pain 5+ for attached characters");
});

it("describes the effects of an ability together", () => {
	const shooting = { attack: "ranged" } as const;

	expect(
		describeEffects([
			{ type: "limitedReroll", value: 1, rolls: ["hit"], when: shooting },
			{ type: "limitedReroll", value: 1, rolls: ["wound"], when: shooting },
			{ type: "limitedReroll", value: 1, rolls: ["damage"], when: shooting },
			{ type: "hitRoll", value: 1 },
			{ type: "hitRoll", value: 1 },
		]),
	).toBe(
		"Re-roll one hit, one wound and one damage roll when shooting, +1 to hit",
	);
	expect(
		describeEffects([
			{ type: "limitedReroll", value: 1, rolls: ["hit"] },
			{ type: "limitedReroll", value: 1, rolls: ["wound"], when: shooting },
		]),
	).toBe("Re-roll one hit roll, Re-roll one wound roll when shooting");
	expect(
		describeEffects([
			{ type: "ignoreHitModifiers", when: shooting },
			{ type: "ignoreSkillModifiers", when: shooting },
			{ type: "ignoreWoundModifiers", when: shooting },
			{ type: "save", value: 1, best: 3 },
		]),
	).toBe(
		"Ignore negative hit, BS and wound modifiers when shooting, +1 save (no better than 3+)",
	);
});

it("describes the abilities of an enhancement together, with the choices that they give", () => {
	const ability = { name: "Enhancement", side: "attack" } as const;
	const lethal: Effect = { type: "keyword", value: "LETHAL HITS" };
	const sustained: Effect = { type: "keyword", value: "SUSTAINED HITS 1" };
	const plusOne: Effect[] = [
		{ type: "strength", value: 1 },
		{ type: "ap", value: 1 },
	];

	expect(
		describeAbilities([
			{ ...ability, effects: plusOne },
			{ ...ability, effects: [lethal], alternative: true },
			{ ...ability, effects: [sustained], alternative: true },
		]),
	).toBe("+1 strength, +1 AP, Lethal Hits or Sustained Hits 1");
	expect(
		describeAbilities([
			{ ...ability, effects: plusOne, alternative: true },
			{ ...ability, effects: [lethal], alternative: true },
		]),
	).toBe("+1 strength, +1 AP, or Lethal Hits");
});

describe("the abilities that a datasheet lists", () => {
	const lethal: Effect = { type: "keyword", value: "LETHAL HITS" };
	const sustained: Effect = { type: "keyword", value: "SUSTAINED HITS 1" };
	const rules = {
		abilities: [
			{
				name: "Psychic Hood",
				side: "defence" as const,
				effects: [
					{ type: "feelNoPain", value: 4, when: { psychic: true } },
				] as Effect[],
			},
			{
				name: "Damaged",
				side: "attack" as const,
				effects: [{ type: "hitRoll", value: -1 }] as Effect[],
			},
			{
				name: "Stealth",
				side: "defence" as const,
				effects: [{ type: "stealth" }] as Effect[],
			},
			{ name: "Hunters", side: "attack" as const, effects: [lethal] },
			{
				name: "Hunters",
				side: "defence" as const,
				effects: [{ type: "woundRoll", value: -1 }] as Effect[],
			},
		],
		armyRules: [
			{
				id: "pacts",
				name: "Dark Pacts",
				abilities: [lethal, sustained].map((effect) => ({
					name: "Dark Pacts",
					side: "attack" as const,
					effects: [effect],
					alternative: true,
				})),
			},
		],
		uncounted: [{ name: "Lucky Token", side: "attack" as const }],
	};
	const list = (kind: ListedAbility["kind"], ...names: string[]) =>
		names.map((name) => ({ name, kind }));

	it.each<[string, ListedAbility["kind"], string]>([
		[
			"Psychic Hood (Psychic)",
			"datasheet",
			"Feel No Pain 4+ against psychic attacks",
		],
		["Damaged: 1-4 wounds remaining", "datasheet", "-1 to hit"],
		["Damaged 5", "core", "-1 to hit"],
		["Hunters", "datasheet", "Lethal Hits, -1 to wound"],
		["Dark Pacts", "faction", "Lethal Hits or Sustained Hits 1"],
		// The effect only has the same name, and the app has the others in other places than the abilities of a unit.
		["Stealth", "core", "Benefit of cover, even against Ignores Cover"],
		["Feel No Pain 5+", "core", "Ignores lost wounds on 5+"],
		["Leader", "core", "Can join a unit"],
		["Acts of Faith", "faction", "Miracle dice in place of rolls"],
		["Conversion", "wargear", "Critical hits on 4+ beyond half range"],
	])("are described if they count: %s", (name, kind, description) => {
		expect(sortListedAbilities(rules, list(kind, name))).toEqual({
			counted: [{ name, kind, description }],
			others: [],
		});
	});

	it("come last if they don't count, after those of them that could change a fight", () => {
		const core = list("core", "Deep Strike", "Stealth", "Deadly Demise 1");
		const own = list("datasheet", "Hunters", "Rally", "Lucky Token (Aura)");
		const { counted, others } = sortListedAbilities(rules, [...core, ...own]);

		expect(counted.map(({ name }) => name)).toEqual(["Stealth", "Hunters"]);
		expect(others).toEqual([
			{ name: "Lucky Token (Aura)", kind: "datasheet", matters: true },
			{ name: "Deep Strike", kind: "core", matters: false },
			{ name: "Deadly Demise 1", kind: "core", matters: false },
			{ name: "Rally", kind: "datasheet", matters: false },
		]);
	});

	it("don't say that they could change a fight if the units are from before the app knew", () => {
		const { uncounted: _, ...before } = rules;

		expect(
			sortListedAbilities(before, list("datasheet", "Lucky Token")).others,
		).toEqual([{ name: "Lucky Token", kind: "datasheet", matters: false }]);
	});
});
