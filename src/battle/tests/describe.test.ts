import { expect, it } from "@jest/globals";
import type { Effect } from "@/simulation/effects";
import {
	describeAbilities,
	describeEffect,
	describeEffects,
} from "../describe";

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
	["One save roll of 6", { type: "substituteSave", value: 6 }],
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
])("describes %s", (description, effect) => {
	expect(describeEffect(effect)).toBe(description);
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
