import { describe, expect, it } from "@jest/globals";
import { parseDice } from "../dice";
import type { Effect, Reroll } from "../effects";
import {
	getChances,
	getDamageChances,
	getWoundRoll,
	reduceDamage,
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

	it("gets a bonus from Heavy if the unit barely moved, or didn't at all", () => {
		const weapon = { skill: 4, keywords: ["HEAVY"] };

		expect(resolve(weapon).hit?.minimum).toBe(4);
		expect(resolve(weapon, { steady: true }).hit?.minimum).toBe(3);
		expect(resolve(weapon, { stationary: true }).hit?.minimum).toBe(3);
		expect(resolve({ skill: 4 }, { steady: true }).hit?.minimum).toBe(4);
	});

	it("gets no bonus from Heavy while the attacker is engaged", () => {
		const weapon = { skill: 4, keywords: ["HEAVY", "CLOSE-QUARTERS"] };
		const getMinimum = (situation: Partial<Situation>) =>
			resolve(weapon, { steady: true, ...situation }).hit?.minimum;

		expect(getMinimum({})).toBe(3);
		expect(getMinimum({ attackerEngaged: true })).toBe(4);
		// The bonus and the penalty for an engaged target cancel each other out.
		expect(getMinimum({ targetEngaged: true })).toBe(4);
	});

	describe("of units that shoot into or out of a combat", () => {
		const getMinimums = (situation: Partial<Situation>) =>
			[
				{},
				{ keywords: ["CLOSE-QUARTERS"] },
				{ effects: [{ type: "noEngagedPenalty" } as const] },
			].map(
				(weapon) => resolve({ skill: 3, ...weapon }, situation).hit?.minimum,
			);

		it("gets worse while the attacker is engaged, unless its weapons or rules are made for that", () => {
			expect(getMinimums({})).toEqual([3, 3, 3]);
			expect(getMinimums({ attackerEngaged: true })).toEqual([4, 3, 3]);
		});

		it("gets worse with Close-Quarters too if it's engaged with another unit", () => {
			expect(
				getMinimums({ attackerEngaged: true, engagedElsewhere: true }),
			).toEqual([4, 4, 3]);
		});

		it("gets worse for everyone if the target is engaged with others", () => {
			expect(getMinimums({ targetEngaged: true })).toEqual([4, 4, 4]);
		});

		it("doesn't get worse in melee", () => {
			const sword = { skill: 3, type: "melee" } as const;

			expect(resolve(sword, { attackerEngaged: true }).hit?.minimum).toBe(3);
		});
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

	describe("against Stealth", () => {
		const stealth: Effect[] = [{ type: "stealth" }];
		const cover: Effect[] = [{ type: "cover" }];
		const getMinimum = (
			target: ReturnType<typeof createTarget>,
			weapon: WeaponOptions = {},
		) => resolve({ skill: 3, ...weapon }, {}, target).hit?.minimum;
		const ignoresCover = { keywords: ["IGNORES COVER"] };

		it("only gets worse if every model has it", () => {
			const hidden = createTarget([{ effects: stealth }, { effects: stealth }]);
			const visible = createTarget([{ effects: stealth }, {}]);

			expect(getMinimum(hidden)).toBe(4);
			expect(getMinimum(visible)).toBe(3);
		});

		it("gets worse even for weapons that ignore cover, but only by 1", () => {
			const hidden = createTarget([{}], { effects: [...stealth, ...cover] });

			expect(getMinimum(hidden, ignoresCover)).toBe(4);
			expect(getMinimum(hidden)).toBe(4);
			expect(getMinimum(hidden, { type: "melee" })).toBe(3);
			expect(
				getMinimum(createTarget([{}], { effects: cover }), ignoresCover),
			).toBe(3);
		});

		it("gets worse if the other models have cover, unless the weapon ignores that", () => {
			const mixed = createTarget([{ effects: stealth }, { effects: cover }]);

			expect(getMinimum(mixed)).toBe(4);
			expect(getMinimum(mixed, ignoresCover)).toBe(3);
		});

		it("doesn't get worse if the target can't have cover at all", () => {
			const noCover: WeaponOptions = { effects: [{ type: "noCover" }] };
			const hidden = createTarget([{}], { effects: stealth });

			expect(getMinimum(hidden, noCover)).toBe(3);
			expect(
				resolve({ skill: 3, ...noCover }, { cover: true }).hit?.minimum,
			).toBe(3);
		});
	});

	it("needs a 6 that isn't critical for snap shooting", () => {
		const { hit } = resolve(
			{ skill: 2, effects: [{ type: "rerollHits", value: "failed" }] },
			{ snapShooting: true },
		);

		expect(hit).toEqual({
			minimum: 6,
			critical: 7,
			rerollUpTo: 0,
			isFinal: true,
		});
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

	it("can't be re-rolled for indirect fire or snap shooting, not even once", () => {
		const effects: Effect[] = [
			{ type: "limitedReroll", rolls: ["hit"], value: 1 },
		];
		const getGain = (situation: Partial<Situation>) =>
			resolve({ effects, keywords: ["INDIRECT FIRE"] }, situation).defence.gains
				.hit;

		expect(getGain({})).toBeGreaterThan(0);
		expect(getGain({ snapShooting: true })).toBe(0);
		expect(getGain({ indirect: true })).toBe(0);
		expect(getGain({ indirect: true, stationary: true, spotted: true })).toBe(
			0,
		);
	});

	it("gains nothing from a 6 that isn't critical in place of another success", () => {
		const getGains = (options: WeaponOptions, snapShooting = false) =>
			resolve({ keywords: ["SUSTAINED HITS 1"], ...options }, { snapShooting })
				.defence.sixGains.hit;

		// A hit wounds half of the time, and a critical one is two of them.
		expect(getGains({}).failure).toBeCloseTo(1);
		expect(getGains({}).success).toBeCloseTo(1 / 2);
		expect(getGains({}, true).failure).toBeCloseTo(1 / 2);
		expect(getGains({}, true).success).toBeCloseTo(0);
		expect(getGains({ keywords: ["TORRENT"] })).toEqual({
			failure: 0,
			success: 0,
		});
	});

	it("isn't needed for Torrent weapons", () => {
		expect(resolve({ keywords: ["TORRENT"] }).hit).toBeNull();
		expect(resolve({ skill: undefined }).hit).toBeNull();
	});

	it("leaves Torrent weapons without Precision", () => {
		const effects: Effect[] = [{ type: "keyword", value: "PRECISION" }];

		expect(resolve({ effects }).precision).toBe(true);
		expect(resolve({ effects, keywords: ["TORRENT"] }).precision).toBe(false);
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

	it("can be taken away, whatever their values", () => {
		const keywords = ["SUSTAINED HITS 2", "LETHAL HITS"];
		const lost: Effect = { type: "lostKeyword", value: "SUSTAINED HITS" };
		const without = { sustainedHits: null, lethalHits: true };
		const target = createTarget([{}], { effects: [lost] });

		expect(resolve({ keywords }, {}, target)).toMatchObject(without);
		expect(resolve({ keywords, effects: [lost] })).toMatchObject(without);
	});

	it("don't add up with other instances", () => {
		const keywords = ["SUSTAINED HITS 1"];
		const effects: Effect[] = [{ type: "keyword", value: "SUSTAINED HITS 2" }];

		expect(resolve({ keywords, effects }).sustainedHits?.bonus).toBe(2);
	});

	it("only apply to weapons with a Damage characteristic", () => {
		const target = createTarget([{ save: 4 }], {
			effects: [{ type: "save", value: 1, when: { damage: 1 } }],
		});
		const getSave = (damage: string, effects: Effect[] = []) =>
			resolve({ damage, effects }, {}, target).defence.save.minimum;

		expect(getSave("1")).toBe(3);
		expect(getSave("2")).toBe(4);
		expect(getSave("D3")).toBe(4);
		expect(getSave("1", [{ type: "damage", value: 1 }])).toBe(3);
	});

	it("only apply to stronger attacks when they say so", () => {
		const target = createTarget([{ toughness: 4 }], {
			effects: [{ type: "woundRoll", value: -1, when: { stronger: true } }],
		});

		expect(resolve({ strength: 5 }, {}, target).defence.wound.minimum).toBe(4);
		expect(resolve({ strength: 4 }, {}, target).defence.wound.minimum).toBe(4);
	});
});

describe("rolls that only succeed or are criticals from a result on", () => {
	it("make every success a critical", () => {
		const effects: Effect[] = [
			{ type: "onlyCriticalHits" },
			{ type: "onlyCriticalWounds" },
		];
		const { hit, defence } = resolve({ skill: 4, strength: 8, effects });

		expect(hit).toMatchObject({ minimum: 4, critical: 4 });
		expect(defence.wound).toMatchObject({ minimum: 2, critical: 2 });
	});

	it("fail below the lowest unmodified hit, however good the weapon is", () => {
		const target = createTarget([{}], {
			effects: [{ type: "lowestHit", value: 4 }],
		});
		const effects: Effect[] = [{ type: "rerollHits", value: "failed" }];

		expect(resolve({ skill: 2, effects }, {}, target).hit).toEqual({
			minimum: 4,
			critical: 6,
			rerollUpTo: 3,
		});
		expect(resolve({ skill: 5 }, {}, target).hit?.minimum).toBe(5);
	});

	it("hit with snap shooting from a better result on", () => {
		const effects: Effect[] = [{ type: "snapHits", value: 5 }];
		const getMinimum = (weapon: WeaponOptions, snapShooting = true) =>
			resolve(weapon, { snapShooting }).hit?.minimum;

		expect(getMinimum({})).toBe(6);
		expect(getMinimum({ effects })).toBe(5);
		expect(getMinimum({ effects, skill: 3 }, false)).toBe(3);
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

describe("modifiers to Strength, AP and Damage", () => {
	const worse: Effect[] = [
		{ type: "strength", value: -1 },
		{ type: "ap", value: -1 },
		{ type: "damage", value: -1 },
		{ type: "halfDamage" },
	];
	const target = createTarget([{ toughness: 4, save: 3 }], { effects: worse });
	const weapon = { strength: 5, ap: 2, damage: "4" };

	it("that make attacks worse can be ignored", () => {
		const effects: Effect[] = [
			{ type: "ignoreStrengthModifiers" },
			{ type: "ignoreApModifiers" },
			{ type: "ignoreDamageModifiers" },
		];
		const weakened = resolve(weapon, {}, target).defence;
		const strong = resolve({ ...weapon, effects }, {}, target).defence;

		expect(weakened.wound.minimum).toBe(4);
		expect(weakened.save.minimum).toBe(4);
		expect(reduceDamage(4, weakened)).toBe(1);
		expect(strong.wound.minimum).toBe(3);
		expect(strong.save.minimum).toBe(5);
		expect(reduceDamage(4, strong)).toBe(4);
	});

	it("that make attacks better still count then", () => {
		const effects: Effect[] = [
			{ type: "ignoreApModifiers" },
			{ type: "ap", value: 1 },
		];

		expect(
			resolve({ ...weapon, effects }, {}, target).defence.save.minimum,
		).toBe(6);
	});
});

describe("a new Damage characteristic", () => {
	it("of a weapon takes the place of its dice, before modifiers", () => {
		const effects: Effect[] = [
			{ type: "newDamage", value: 8 },
			{ type: "damage", value: 1 },
		];

		expect(resolve({ damage: "D6+2", effects }).damage).toMatchObject({
			count: 0,
			bonus: 9,
		});
	});

	it("that a model gives to the attacks against it is all that they do", () => {
		const target = createTarget([
			{ effects: [{ type: "newDamage", value: 1 }] },
		]);

		expect(reduceDamage(6, resolve({}, {}, target).defence)).toBe(1);
	});
});

describe("saves", () => {
	it.each([
		[4, 2],
		[2, 2],
	])("of %i+ take a new value of 2+, before AP", (save, expected) => {
		const effects: Effect[] = [{ type: "newSave", value: 2 }];
		const target = createTarget([{ save, effects }]);

		expect(resolve({}, {}, target).defence.save.minimum).toBe(expected);
		expect(resolve({ ap: 1 }, {}, target).defence.save.minimum).toBe(3);
	});

	it("that are already better don't get worse", () => {
		const effects: Effect[] = [{ type: "newSave", value: 4 }];
		const target = createTarget([{ save: 3, effects }]);

		expect(resolve({}, {}, target).defence.save.minimum).toBe(3);
	});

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

	it("are re-rolled by rules for invulnerable saves only when it's used", () => {
		const effects: Effect[] = [
			{ type: "invulnerable", value: 5 },
			{ type: "rerollInvulnerableSaves", value: "failed" },
		];
		const target = createTarget([{ save: 4, effects }]);
		const getSave = (ap: number) => resolve({ ap }, {}, target).defence.save;

		expect(getSave(0)).toMatchObject({ minimum: 4, rerollUpTo: 0 });
		// The defender can choose which of two equal saves it uses.
		expect(getSave(1)).toMatchObject({ minimum: 5, rerollUpTo: 4 });
		expect(getSave(2)).toMatchObject({ minimum: 5, rerollUpTo: 4 });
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
