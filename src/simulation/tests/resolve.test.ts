import { describe, expect, it } from "@jest/globals";
import { parseDice } from "../dice";
import type { Effect, Reroll } from "../effects";
import {
	getChances,
	getDamageChances,
	getWoundRoll,
	resolveWeapon,
} from "../resolve";
import type { Situation } from "../types";
import { createTarget, createWeapon, SITUATION } from "./fixtures";

type WeaponOptions = Parameters<typeof createWeapon>[0];

function resolve(
	weapon: WeaponOptions,
	situation: Partial<Situation> = {},
	target = createTarget(),
) {
	const resolved = resolveWeapon(
		createWeapon(weapon),
		{ ...SITUATION, ...situation },
		target,
	);
	const defence = resolved.defences[0];
	if (!defence) throw new Error("The target needs a group.");

	return { ...resolved, defence };
}

describe("wound roll", () => {
	it.each([
		[8, 4, 2],
		[5, 4, 3],
		[4, 4, 4],
		[3, 4, 5],
		[2, 4, 6],
		[4, 7, 5],
	])(
		"Strength %i against Toughness %i needs %i+",
		(strength, toughness, roll) => {
			expect(getWoundRoll(strength, toughness)).toBe(roll);
		},
	);
});

describe("hit roll", () => {
	const plusOne: Effect = { type: "hitRoll", value: 1 };

	it("never changes by more than 1", () => {
		expect(
			resolve({ skill: 4, effects: [plusOne, plusOne] }).hit?.minimum,
		).toBe(3);
	});

	it("changes further when the skill is better too", () => {
		const effects: Effect[] = [plusOne, { type: "skill", value: 1 }];

		expect(resolve({ skill: 4, effects }).hit?.minimum).toBe(2);
	});

	it("gets a bonus from Heavy while stationary", () => {
		const weapon = { skill: 4, keywords: ["HEAVY"] };

		expect(resolve(weapon).hit?.minimum).toBe(4);
		expect(resolve(weapon, { stationary: true }).hit?.minimum).toBe(3);
	});

	it("gets worse against targets in cover, but not below 6+", () => {
		const cover = { cover: true };

		expect(resolve({ skill: 3 }, cover).hit?.minimum).toBe(4);
		expect(resolve({ skill: 6 }, cover).hit?.minimum).toBe(6);
		expect(resolve({ skill: 3, type: "melee" }, cover).hit?.minimum).toBe(3);
		expect(
			resolve({ skill: 3, keywords: ["IGNORES COVER"] }, cover).hit?.minimum,
		).toBe(3);
		expect(
			resolve({ skill: 3, keywords: ["PSYCHIC"] }, cover).hit?.minimum,
		).toBe(3);
	});

	it("only gets worse against Stealth if every model has it", () => {
		const stealth: Effect[] = [{ type: "cover" }];
		const hidden = createTarget([{ effects: stealth }, { effects: stealth }]);
		const visible = createTarget([{ effects: stealth }, {}]);

		expect(resolve({ skill: 3 }, {}, hidden).hit?.minimum).toBe(4);
		expect(resolve({ skill: 3 }, {}, visible).hit?.minimum).toBe(3);
	});

	it("needs a 6 that isn't critical for snap shooting", () => {
		const { hit } = resolve(
			{ skill: 2, effects: [{ type: "rerollHits", value: "failed" }] },
			{ snapShooting: true },
		);

		expect(hit).toEqual({ minimum: 6, critical: 7, rerollUpTo: 0 });
	});

	it("needs a 6 for indirect fire, or a 4 when the target is spotted", () => {
		const weapon = { skill: 2, keywords: ["INDIRECT FIRE"] };

		expect(resolve(weapon).hit?.minimum).toBe(2);
		expect(resolve(weapon, { indirect: true }).hit?.minimum).toBe(6);
		expect(
			resolve(weapon, { indirect: true, stationary: true, spotted: true }).hit
				?.minimum,
		).toBe(4);
	});

	it("isn't needed for Torrent weapons", () => {
		expect(resolve({ keywords: ["TORRENT"] }).hit).toBeNull();
		expect(resolve({ skill: undefined }).hit).toBeNull();
	});
});

describe("re-rolls", () => {
	function getChance(value: Reroll) {
		const { hit } = resolve({
			skill: 4,
			effects: [{ type: "rerollHits", value }],
		});
		return hit && getChances(hit);
	}

	it("improve the chance to succeed", () => {
		expect(getChance("ones")?.success).toBeCloseTo(1 / 2 + (1 / 6) * (1 / 2));
		expect(getChance("onesAndTwos")?.success).toBeCloseTo(
			1 / 2 + (2 / 6) * (1 / 2),
		);
		expect(getChance("failed")?.success).toBeCloseTo(3 / 4);
		expect(getChance("nonCritical")?.critical).toBeCloseTo(11 / 36);
	});

	it("of rolls of 1 and 2 leave a 2 that succeeds", () => {
		const effects: Effect[] = [{ type: "rerollHits", value: "onesAndTwos" }];

		expect(resolve({ skill: 2, effects }).hit?.rerollUpTo).toBe(1);
		expect(resolve({ skill: 4, effects }).hit?.rerollUpTo).toBe(2);
	});

	it("only happen for damage below the average", () => {
		const effects: Effect[] = [{ type: "rerollDamage", value: "failed" }];

		expect(resolve({ damage: "D6", effects }).rerollDamageUpTo).toBe(3);
		expect(resolve({ damage: "D6+2", effects }).rerollDamageUpTo).toBe(5);
		expect(resolve({ damage: "3", effects }).rerollDamageUpTo).toBe(0);
	});
});

describe("critical wounds", () => {
	it("use the best Anti ability that matches the target", () => {
		const keywords = ["ANTI-INFANTRY 4+", "ANTI-VEHICLE 2+"];
		const { wound } = resolve({ strength: 1, keywords }).defence;

		expect(wound).toMatchObject({ minimum: 4, critical: 4 });
	});

	it("are worth more than Lethal Hits when they ignore a good save", () => {
		const keywords = ["LETHAL HITS", "DEVASTATING WOUNDS"];
		const armoured = createTarget([{ save: 2 }]);

		expect(resolve({ keywords }).lethalHits).toBe(true);
		expect(
			resolve({ keywords: [...keywords, "ANTI-INFANTRY 2+"] }, {}, armoured)
				.lethalHits,
		).toBe(false);
	});
});

describe("abilities with conditions", () => {
	it("only apply to targets that match", () => {
		const keywords = ["SUSTAINED HITS 2: NON-MONSTER/VEHICLE"];
		const vehicle = createTarget([{}], { keywords: ["VEHICLE"] });

		expect(resolve({ keywords }).sustainedHits?.bonus).toBe(2);
		expect(resolve({ keywords }, {}, vehicle).sustainedHits).toBeNull();
	});

	it("only apply to psychic attacks, or to the others", () => {
		const getMinimum = (psychic: boolean, keywords: string[]) =>
			resolve({
				skill: 4,
				keywords,
				effects: [{ type: "hitRoll", value: 1, when: { psychic } }],
			}).hit?.minimum;

		expect(getMinimum(true, ["PSYCHIC"])).toBe(3);
		expect(getMinimum(true, [])).toBe(4);
		expect(getMinimum(false, ["PSYCHIC"])).toBe(4);
		expect(getMinimum(false, [])).toBe(3);
	});

	it("only apply to weapons of a kind, whatever their values", () => {
		const getMinimum = (weapon: string, keywords: string[]) =>
			resolve({
				skill: 4,
				keywords,
				effects: [{ type: "hitRoll", value: 1, when: { weapon } }],
			}).hit?.minimum;

		expect(getMinimum("MELTA", ["MELTA 2"])).toBe(3);
		expect(getMinimum("BLAST/MELTA", ["MELTA 2"])).toBe(3);
		expect(getMinimum("CLOSE-QUARTERS", ["PISTOL"])).toBe(3);
		expect(getMinimum("MELTA", ["BLAST"])).toBe(4);
	});

	it("don't add up with other instances", () => {
		const keywords = ["SUSTAINED HITS 1"];
		const effects: Effect[] = [{ type: "keyword", value: "SUSTAINED HITS 2" }];

		expect(resolve({ keywords, effects }).sustainedHits?.bonus).toBe(2);
	});

	it("only apply to stronger attacks when they say so", () => {
		const target = createTarget([{ toughness: 4 }], {
			effects: [{ type: "woundRoll", value: -1, when: { stronger: true } }],
		});

		expect(resolve({ strength: 5 }, {}, target).defence.wound.minimum).toBe(4);
		expect(resolve({ strength: 4 }, {}, target).defence.wound.minimum).toBe(4);
	});
});

describe("wound modifiers", () => {
	it("change when the attack gets weaker or the target less tough", () => {
		const weaker = createTarget([{ toughness: 4 }], {
			effects: [{ type: "strength", value: -1 }],
		});
		const effects: Effect[] = [{ type: "targetToughness", value: -1 }];

		expect(resolve({ strength: 5 }, {}, weaker).defence.wound.minimum).toBe(4);
		expect(resolve({ strength: 4, effects }).defence.wound.minimum).toBe(3);
	});

	it("that make it harder can be ignored", () => {
		const target = createTarget([{ toughness: 4 }], {
			effects: [{ type: "woundRoll", value: -1 }],
		});
		const effects: Effect[] = [{ type: "ignoreWoundModifiers" }];

		expect(resolve({}, {}, target).defence.wound.minimum).toBe(5);
		expect(resolve({ effects }, {}, target).defence.wound.minimum).toBe(4);
	});
});

describe("saves", () => {
	it("get worse because of the attacker, unlike invulnerable saves", () => {
		const effects: Effect[] = [{ type: "targetSave", value: -1 }];
		const guarded = createTarget([
			{ save: 4, effects: [{ type: "invulnerable", value: 4 }] },
		]);

		expect(
			resolve({ effects }, {}, createTarget([{ save: 3 }])).defence.save
				.minimum,
		).toBe(4);
		expect(resolve({ effects }, {}, guarded).defence.save.minimum).toBe(4);
	});

	it.each([
		[5, 4],
		[4, 3],
		[3, 3],
		[2, 2],
	])("of %i+ become %i+ when they can't improve past 3+", (save, improved) => {
		const target = createTarget([
			{ save, effects: [{ type: "save", value: 1, best: 3 }] },
		]);

		expect(resolve({}, {}, target).defence.save.minimum).toBe(improved);
	});

	it("improve up to a limit after everything else that changes them", () => {
		const target = createTarget([
			{
				save: 4,
				effects: [
					{ type: "save", value: 1, best: 3 },
					{ type: "save", value: 1 },
				],
			},
		]);

		expect(resolve({}, {}, target).defence.save.minimum).toBe(3);
	});

	it("use the invulnerable save when it's better", () => {
		const target = createTarget([
			{ save: 3, effects: [{ type: "invulnerable", value: 5 }] },
		]);

		expect(resolve({ ap: 1 }, {}, target).defence.save.minimum).toBe(4);
		expect(resolve({ ap: 4 }, {}, target).defence.save.minimum).toBe(5);
	});

	it("always fail on a 1 and can become impossible", () => {
		expect(
			resolve({}, {}, createTarget([{ save: 1 }])).defence.save.minimum,
		).toBe(2);
		expect(
			resolve({ ap: 3 }, {}, createTarget([{ save: 5 }])).defence.save.minimum,
		).toBe(7);
	});
});

describe("damage roll", () => {
	it("is re-rolled up to a result", () => {
		const chances = getDamageChances({
			damage: parseDice("D6"),
			rerollDamageUpTo: 3,
		});

		expect(chances.get(1)).toBeCloseTo(1 / 12);
		expect(chances.get(6)).toBeCloseTo(1 / 6 + 1 / 12);
	});

	it("never does less than 1 damage", () => {
		const damage = { ...parseDice("1"), bonus: -1 };

		expect(getDamageChances({ damage, rerollDamageUpTo: 0 })).toEqual(
			new Map([[1, 1]]),
		);
	});
});
