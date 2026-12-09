import { expect, it } from "@jest/globals";
import type { Effect } from "@/simulation/effects";
import { describeEffect } from "../describe";

it.each<[string, Effect]>([
	["+1 to hit", { type: "hitRoll", value: 1 }],
	[
		"-1 damage when shooting",
		{ type: "damage", value: -1, when: { attack: "ranged" } },
	],
	["Re-roll wound rolls of 1", { type: "rerollWounds", value: "ones" }],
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
])("describes %s", (description, effect) => {
	expect(describeEffect(effect)).toBe(description);
});
