import type { Effect } from "@/simulation/effects";
import { expect, it } from "@jest/globals";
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
])("describes %s", (description, effect) => {
	expect(describeEffect(effect)).toBe(description);
});
