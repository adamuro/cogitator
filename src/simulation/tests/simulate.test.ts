import { describe, expect, it } from "@jest/globals";
import type { Effect, LimitedRoll } from "../effects";
import { getRuns, simulate } from "../simulate";
import { createTarget, createWeapon, fight, SITUATION } from "./fixtures";

/* The expected numbers are worked out by hand from the chance of each roll. */

describe("attack sequence", () => {
	it("rolls to hit, to wound and to save", () => {
		const target = createTarget([{ save: 3 }]);
		const { weapon, slain } = fight({ attacks: "10" }, target);

		expect(weapon.attacks.mean).toBe(10);
		expect(weapon.hits.mean).toBeCloseTo(10 * (4 / 6), 1);
		expect(weapon.wounds.mean).toBeCloseTo(10 * (4 / 6) * (3 / 6), 1);
		expect(slain.mean).toBeCloseTo(10 * (4 / 6) * (3 / 6) * (2 / 6), 1);
	});

	it("reports the standard deviation", () => {
		const { weapon } = fight({ attacks: "10" });

		expect(weapon.attacks.deviation).toBe(0);
		expect(weapon.hits.deviation).toBeCloseTo(Math.sqrt(10 * (4 / 18)), 1);
	});

	it("adds up the attacks of every weapon", () => {
		const { weapon } = fight({ attacks: "D6+1", count: 3 });

		expect(weapon.attacks.mean).toBeCloseTo(3 * 4.5, 1);
	});

	it("describes every possible result", () => {
		const { slain, damage } = fight({ attacks: "3" });

		expect(slain.chances).toHaveLength(4);
		expect(slain.chances.reduce((sum, chance) => sum + chance)).toBeCloseTo(1);
		expect(damage.chances[3]).toBeCloseTo((2 / 6) ** 3, 1);
	});

	it("gives the same result for the same fight", () => {
		expect(fight({ attacks: "2D6" })).toEqual(fight({ attacks: "2D6" }));
	});
});

describe("weapon abilities", () => {
	it("adds hits with Sustained Hits", () => {
		const { weapon } = fight({ keywords: ["SUSTAINED HITS 2"] });

		expect(weapon.hits.mean).toBeCloseTo(4 + 2, 1);
	});

	it("wounds automatically with Lethal Hits", () => {
		const target = createTarget([{ toughness: 8 }]);
		const { weapon } = fight({ keywords: ["LETHAL HITS"] }, target);

		expect(weapon.hits.mean).toBeCloseTo(4, 1);
		expect(weapon.wounds.mean).toBeCloseTo(1 + 3 / 6, 1);
	});

	it("combines Lethal Hits with Sustained Hits", () => {
		const target = createTarget([{ toughness: 8 }]);
		const keywords = ["LETHAL HITS", "SUSTAINED HITS 1"];
		const { weapon } = fight({ keywords }, target);

		expect(weapon.hits.mean).toBeCloseTo(5, 1);
		expect(weapon.wounds.mean).toBeCloseTo(1 + 4 / 6, 1);
	});

	it("ignores saves with Devastating Wounds", () => {
		const target = createTarget([{ save: 2 }]);
		const keywords = ["TORRENT", "DEVASTATING WOUNDS"];
		const { weapon } = fight({ keywords }, target);

		expect(weapon.wounds.mean).toBeCloseTo(3, 1);
		expect(weapon.unsaved.mean).toBeCloseTo(1 + 2 / 6, 1);
	});

	it("never damages more than one model with each Devastating Wound", () => {
		const target = createTarget([{ save: 2, wounds: 2 }]);
		const { weapon } = fight(
			{ damage: "5", keywords: ["DEVASTATING WOUNDS"] },
			target,
		);

		expect(weapon.slain.mean).toBeCloseTo(weapon.unsaved.mean, 5);
		expect(weapon.damage.mean).toBeCloseTo(weapon.unsaved.mean * 2, 5);
	});

	it("adds attacks with Rapid Fire and damage with Melta within half range", () => {
		const weapon = {
			attacks: "2",
			damage: "1",
			keywords: ["RAPID FIRE 1", "MELTA 2"],
		};
		const target = createTarget([{ wounds: 10 }]);
		const far = fight(weapon, target).weapon;
		const near = fight(weapon, target, { halfRange: true }).weapon;

		expect(far.attacks.mean).toBe(2);
		expect(near.attacks.mean).toBe(3);
		expect(near.damage.mean).toBeCloseTo(3 * (2 / 6) * 3, 1);
	});

	it("adds attacks with Blast and Cleave for every five models", () => {
		const twelve = createTarget([{ models: 12 }]);
		const sixteen = createTarget([{ models: 16 }]);

		// These are the examples from the core rules.
		expect(
			fight({ attacks: "3", keywords: ["BLAST 2"] }, twelve).weapon.attacks
				.mean,
		).toBe(7);
		expect(
			fight({ attacks: "3", keywords: ["CLEAVE 1"] }, sixteen).weapon.attacks
				.mean,
		).toBe(6);
	});
});

describe("damage", () => {
	it("is wasted when it exceeds the wounds of a model", () => {
		const { weapon } = fight({ damage: "3" });

		expect(weapon.damage.mean).toBeCloseTo(weapon.unsaved.mean, 5);
		expect(weapon.wasted.mean).toBeCloseTo(weapon.unsaved.mean * 2, 5);
	});

	it("can be reduced, but not below 1", () => {
		const target = createTarget([{ wounds: 10 }], {
			effects: [{ type: "damage", value: -1 }],
		});
		const three = fight({ damage: "3" }, target).weapon;
		const one = fight({ damage: "1" }, target).weapon;

		expect(three.damage.mean).toBeCloseTo(three.unsaved.mean * 2, 5);
		expect(one.damage.mean).toBeCloseTo(one.unsaved.mean, 5);
	});

	it("is rounded up when it's halved", () => {
		const target = createTarget([
			{ wounds: 10, effects: [{ type: "halfDamage" }] },
		]);
		const { weapon } = fight({ damage: "3" }, target);

		expect(weapon.damage.mean).toBeCloseTo(weapon.unsaved.mean * 2, 5);
	});

	it.each<[Effect, number]>([
		[{ type: "damage", value: -1 }, 2],
		[{ type: "halfDamage" }, 2],
		[{ type: "newDamage", value: 1 }, 1],
	])("is changed for Devastating Wounds too (%j)", (effect, each) => {
		const { weapon } = fight(
			// Everything that wounds is a critical wound.
			{
				strength: 1,
				damage: "3",
				keywords: ["TORRENT", "DEVASTATING WOUNDS"],
			},
			createTarget([{ save: 2, wounds: 10 }], { effects: [effect] }),
		);

		expect(weapon.unsaved.mean).toBeCloseTo(1, 1);
		expect(weapon.damage.mean).toBeCloseTo(weapon.unsaved.mean * each, 5);
	});

	it("can be ignored with Feel No Pain", () => {
		const target = createTarget([
			{ wounds: 10, effects: [{ type: "feelNoPain", value: 5 }] },
		]);
		const { weapon } = fight({ damage: "3" }, target);

		expect(weapon.damage.mean).toBeCloseTo(
			weapon.unsaved.mean * 3 * (4 / 6),
			1,
		);
	});
});

describe("allocation", () => {
	it("uses the lowest saves for the first models", () => {
		const target = createTarget([
			{ id: "shield", models: 1, save: 7 },
			{ id: "armour", models: 1, save: 2 },
		]);
		const { groups } = fight(
			{ attacks: "2", strength: 8, keywords: ["TORRENT"] },
			target,
		);

		// The armoured model only dies if both attacks wound and both saves are a 1.
		expect(groups[1]?.slain.mean).toBeCloseTo((5 / 6) ** 2 / 36, 2);
	});

	it("attacks characters last", () => {
		const target = createTarget([
			{ id: "captain", models: 1, character: true },
			{ id: "squad", models: 2 },
		]);
		const { groups } = fight({ attacks: "2" }, target);

		expect(groups[0]?.slain.mean).toBe(0);
		expect(groups[1]?.slain.mean).toBeGreaterThan(0);
	});

	it("picks out characters with Precision", () => {
		const target = createTarget([
			{ id: "squad", models: 5 },
			{ id: "captain", models: 1, wounds: 5, character: true },
		]);
		const { groups } = fight({ attacks: "2", keywords: ["PRECISION"] }, target);

		expect(groups[0]?.slain.mean).toBe(0);
		expect(groups[1]?.damage.mean).toBeCloseTo(2 * (2 / 6), 1);
	});

	it("uses the Toughness of the bodyguards, not of their leader", () => {
		const target = createTarget([
			{ id: "squad", toughness: 4 },
			{
				id: "leader",
				models: 1,
				toughness: 8,
				character: true,
				attached: true,
			},
		]);
		const { weapon } = fight({}, target);

		expect(weapon.wounds.mean).toBeCloseTo(4 * (3 / 6), 1);
	});
});

describe("dice that replace a roll", () => {
	// Every attack wounds on a 2+ and isn't saved, unless told otherwise.
	const sure = { attacks: "1", strength: 8, keywords: ["TORRENT"] };
	const big = createTarget([{ models: 1, wounds: 10 }]);

	it("makes one hit roll a success", () => {
		const effects: Effect[] = [{ type: "substituteHit", value: 6 }];
		const { weapon } = fight({ attacks: "2", skill: 4, effects });

		expect(weapon.hits.mean).toBeCloseTo(1 + 3 / 6, 1);
	});

	it("counts as an unmodified roll, which can be a critical", () => {
		const effects: Effect[] = [{ type: "substituteHit", value: 6 }];
		const keywords = ["LETHAL HITS"];
		const target = createTarget([{ toughness: 12 }]);
		const { weapon } = fight({ attacks: "1", keywords, effects }, target);

		expect(weapon.wounds.mean).toBe(1);
	});

	it("isn't used when it would fail", () => {
		const effects: Effect[] = [{ type: "substituteHit", value: 2 }];
		const weapon = { attacks: "2", skill: 4 };

		expect(fight({ ...weapon, effects }).weapon.hits.mean).toBe(
			fight(weapon).weapon.hits.mean,
		);
	});

	it("is used for the weapon that gains most from it", () => {
		const effects: Effect[] = [{ type: "substituteHit", value: 6 }];
		const { weapons } = fight(
			[
				{ id: "bolter", attacks: "2", effects },
				{ id: "melta", attacks: "1", skill: 4, damage: "D6", effects },
			],
			createTarget([{ wounds: 10 }]),
		);

		expect(weapons[0]?.hits.mean).toBeCloseTo(2 * (4 / 6), 1);
		expect(weapons[1]?.hits.mean).toBe(1);
	});

	it("makes one wound roll a success", () => {
		const effects: Effect[] = [{ type: "substituteWound", value: 6 }];
		const keywords = ["TORRENT"];
		const target = createTarget([{ toughness: 12 }]);
		const { weapon } = fight({ attacks: "2", keywords, effects }, target);

		expect(weapon.wounds.mean).toBeCloseTo(1 + 1 / 6, 1);
	});

	it("replaces one die of a damage roll", () => {
		const getDamage = (damage: string) =>
			fight(
				{ ...sure, damage, effects: [{ type: "substituteDamage", value: 6 }] },
				big,
			).weapon.damage.mean;

		expect(getDamage("D6")).toBeCloseTo((5 / 6) * 6, 1);
		expect(getDamage("D3+1")).toBeCloseTo((5 / 6) * 4, 1);
		// A 6 and a D6 are 9 on average, because the model only has 10 wounds.
		expect(getDamage("2D6")).toBeCloseTo((5 / 6) * 9, 1);
	});

	it("makes one saving throw a success", () => {
		const target = createTarget([{ save: 6 }], {
			effects: [{ type: "substituteSave", value: 6 }],
		});
		const { weapon } = fight({ ...sure, attacks: "2" }, target);

		// The die is used for one of the saves if both attacks wound.
		expect(weapon.unsaved.mean).toBeCloseTo((25 / 36) * (5 / 6), 1);
	});

	it("isn't used for a saving throw that it can't pass", () => {
		const target = createTarget([{ save: 7 }], {
			effects: [{ type: "substituteSave", value: 6 }],
		});

		expect(fight(sure, target).weapon.unsaved.mean).toBeCloseTo(5 / 6, 1);
	});

	it("is kept for the save of the weapon that does the most damage", () => {
		// A Miracle dice of 6 passes a 6+ invulnerable save, even against the lascannon that attacks last.
		const target = createTarget([{ wounds: 3 }], {
			effects: [
				{ type: "invulnerable", value: 6 },
				{ type: "substituteSave", value: 6 },
			],
		});
		const { weapons } = fight(
			[
				{ ...sure, id: "bolter" },
				{ ...sure, id: "lascannon", ap: 3, damage: "D6+1" },
			],
			target,
		);

		expect(weapons[0]?.unsaved.mean).toBeCloseTo((5 / 6) * (5 / 6), 1);
		expect(weapons[1]?.unsaved.mean).toBe(0);
	});

	describe("for a save of the last model", () => {
		const bolter = { ...sure, id: "bolter" };
		const createModel = (save: number) =>
			createTarget([{ models: 1, wounds: 1, save }], {
				effects: [{ type: "substituteSave", value: 6 }],
			});

		it("is kept when the save will likely succeed anyway and a later one needs it more", () => {
			const lascannon = { ...sure, id: "lascannon", ap: 4, damage: "D6+1" };
			const { weapons, slain } = fight([bolter, lascannon], createModel(2));

			// Only a failed save against the bolter kills the model, because the die saves it from the lascannon.
			expect(slain.mean).toBeCloseTo((5 / 6) * (1 / 6), 2);
			expect(weapons[1]?.unsaved.mean).toBe(0);
		});

		it("is used against a weaker weapon when the later one will likely miss", () => {
			// The lascannon only wounds on a 6, which makes the bolter more likely to kill the model.
			const lascannon = { ...sure, id: "lascannon", strength: 2, ap: 1 };
			const { weapons, slain } = fight([bolter, lascannon], createModel(4));

			expect(weapons[0]?.unsaved.mean).toBe(0);
			expect(slain.mean).toBeCloseTo((5 / 6) * (1 / 6) * (2 / 3), 2);
		});
	});
});

describe("limited re-rolls", () => {
	const once = (...rolls: LimitedRoll[]): Effect[] => [
		{ type: "limitedReroll", value: 1, rolls },
	];

	it("re-roll one failed hit roll", () => {
		const { weapon } = fight({
			attacks: "2",
			skill: 4,
			effects: once("hit"),
		});

		// Unless both attacks hit, one of them gets another chance.
		expect(weapon.hits.mean).toBeCloseTo(1 + (3 / 4) * (1 / 2), 1);
	});

	it("re-roll one failed wound roll", () => {
		const keywords = ["TORRENT"];
		const { weapon } = fight({
			attacks: "2",
			keywords,
			effects: once("wound"),
		});

		expect(weapon.wounds.mean).toBeCloseTo(1 + (3 / 4) * (1 / 2), 1);
	});

	it("re-roll one damage roll below the average", () => {
		const sure = { attacks: "1", strength: 8, keywords: ["TORRENT"] };
		const big = createTarget([{ models: 1, wounds: 10 }]);
		const { weapon } = fight(
			{ ...sure, damage: "D6", effects: once("damage") },
			big,
		);

		// Rolls of 1 to 3 are rolled again.
		expect(weapon.damage.mean).toBeCloseTo((5 / 6) * (3.5 / 2 + 5 / 2), 1);
	});

	it("don't re-roll damage that destroys the model anyway", () => {
		const weapon = { strength: 8, keywords: ["TORRENT"], damage: "D3" };

		expect(
			fight({ ...weapon, effects: once("damage") }).weapon.damage.mean,
		).toBe(fight(weapon).weapon.damage.mean);
	});

	it("are one re-roll for either roll when the rule says or", () => {
		const { weapon } = fight({
			attacks: "1",
			skill: 4,
			effects: once("hit", "wound"),
		});

		// The wound roll can only be re-rolled if the hit roll wasn't.
		expect(weapon.hits.mean).toBeCloseTo(3 / 4, 1);
		expect(weapon.wounds.mean).toBeCloseTo((1 / 2) * (3 / 4) + 1 / 4 / 2, 1);
	});

	it("can't re-roll a roll again", () => {
		const weapon = { attacks: "3", skill: 4 };
		const rerolled = [{ type: "rerollHits", value: "failed" } as const];

		expect(
			fight({ ...weapon, effects: [...rerolled, ...once("hit")] }).weapon.hits
				.mean,
		).toBe(fight({ ...weapon, effects: rerolled }).weapon.hits.mean);
	});

	it("are used for the weapon that gains most from them", () => {
		const effects = once("hit");
		const { weapons } = fight(
			[
				{ id: "bolter", attacks: "2", effects },
				{ id: "melta", attacks: "1", skill: 4, damage: "D6", effects },
			],
			createTarget([{ wounds: 10 }]),
		);

		expect(weapons[0]?.hits.mean).toBeCloseTo(2 * (4 / 6), 1);
		expect(weapons[1]?.hits.mean).toBeCloseTo(3 / 4, 1);
	});

	it("are used on a weaker weapon when the better one will likely have nothing to re-roll", () => {
		const effects = once("hit");
		const { weapons } = fight(
			[
				{ id: "bolter", attacks: "2", effects },
				// A miss is worth three times as much, but only one attack in six misses.
				{ id: "axe", attacks: "1", skill: 2, damage: "3", effects },
			],
			createTarget([{ wounds: 10 }]),
		);

		const missed = 1 - (4 / 6) ** 2;
		expect(weapons[0]?.hits.mean).toBeCloseTo((2 + missed) * (4 / 6), 1);
	});

	it("re-roll as many rolls as the rule allows", () => {
		const { weapon } = fight({
			attacks: "3",
			skill: 4,
			effects: [{ type: "limitedReroll", value: 2, rolls: ["hit"] }],
		});

		// One attack misses 3 times in 8, and two or all three of them 4 times in 8.
		expect(weapon.hits.mean).toBeCloseTo(3 / 2 + (3 / 8 + 2 * (4 / 8)) / 2, 1);
	});

	it("aren't all kept for a weapon that only needs one of them", () => {
		const effects: Effect[] = [
			{ type: "limitedReroll", value: 2, rolls: ["hit"] },
		];
		const { weapons } = fight(
			[
				{ id: "bolter", attacks: "1", skill: 4, effects },
				{ id: "melta", attacks: "1", skill: 4, damage: "6", effects },
			],
			createTarget([{ wounds: 10 }]),
		);

		expect(weapons[0]?.hits.mean).toBeCloseTo(3 / 4, 1);
		expect(weapons[1]?.hits.mean).toBeCloseTo(3 / 4, 1);
	});
});

describe("a roll changed to a 6", () => {
	// Every attack wounds on a 2+ and isn't saved, unless told otherwise.
	const sure = { attacks: "1", strength: 8, keywords: ["TORRENT"] };
	const big = createTarget([{ models: 1, wounds: 10 }]);
	const once = (...rolls: LimitedRoll[]): Effect[] => [
		{ type: "changeToSix", value: 1, rolls },
	];

	it("makes one failed hit roll a success", () => {
		const { weapon } = fight({
			attacks: "2",
			skill: 4,
			effects: once("hit"),
		});

		// Unless both attacks hit, one of those that didn't does now.
		expect(weapon.hits.mean).toBeCloseTo(1 + 3 / 4, 1);
	});

	it("makes one failed wound roll a success", () => {
		const { weapon } = fight({
			attacks: "2",
			keywords: ["TORRENT"],
			effects: once("wound"),
		});

		expect(weapon.wounds.mean).toBeCloseTo(1 + 3 / 4, 1);
	});

	it("is for either roll when the rule says or", () => {
		const { weapon } = fight({
			attacks: "1",
			skill: 4,
			effects: once("hit", "wound"),
		});

		// The wound roll can only be changed if the hit roll wasn't.
		expect(weapon.hits.mean).toBe(1);
		expect(weapon.wounds.mean).toBeCloseTo(1 / 2 + (1 / 2) * (1 / 2), 1);
	});

	it("is kept for a roll that's harder to make", () => {
		const { weapon } = fight({
			attacks: "10",
			strength: 2,
			effects: once("hit", "wound"),
		});

		// A hit only wounds on a 6, so one of the wound rolls almost always fails.
		expect(weapon.hits.mean).toBeCloseTo(10 * (4 / 6), 1);
		expect(weapon.wounds.mean).toBeCloseTo(10 * (4 / 6) * (1 / 6) + 1, 1);
	});

	it("is kept for the weapon that gains most from it", () => {
		const effects = once("hit");
		const { weapons } = fight(
			[
				{ id: "bolter", attacks: "2", effects },
				{ id: "melta", attacks: "1", skill: 4, damage: "D6", effects },
			],
			big,
		);

		expect(weapons[0]?.hits.mean).toBeCloseTo(2 * (4 / 6), 1);
		expect(weapons[1]?.hits.mean).toBe(1);
	});

	it("is kept for a damage roll if that gains more", () => {
		const { weapon } = fight(
			{ attacks: "10", damage: "D6", effects: once("hit", "damage") },
			createTarget([{ wounds: 100 }]),
		);

		// A miss would only be half of a wound roll with 3.5 damage.
		expect(weapon.hits.mean).toBeCloseTo(10 * (4 / 6), 1);
		expect(weapon.damage.mean).toBeGreaterThan(
			10 * (4 / 6) * (1 / 2) * 3.5 + 3,
		);
	});

	it("makes a success a critical one if none of the rolls failed", () => {
		const { weapon } = fight({
			attacks: "1",
			skill: 2,
			keywords: ["SUSTAINED HITS 1"],
			effects: once("hit"),
		});

		expect(weapon.hits.mean).toBe(2);
	});

	it("makes a hit wound by itself with Lethal Hits", () => {
		const { weapon } = fight(
			{ attacks: "1", keywords: ["LETHAL HITS"], effects: once("hit") },
			createTarget([{ toughness: 12 }]),
		);

		expect(weapon.wounds.mean).toBe(1);
	});

	it("makes a wound a Devastating one", () => {
		const { weapon } = fight(
			{
				...sure,
				keywords: ["TORRENT", "DEVASTATING WOUNDS"],
				effects: once("wound"),
			},
			createTarget([{ save: 2 }]),
		);

		expect(weapon.unsaved.mean).toBe(1);
	});

	it("has the better AP that a rule gives to critical wounds", () => {
		const { weapon } = fight(
			{
				attacks: "1",
				keywords: ["TORRENT"],
				effects: [
					...once("wound"),
					{ type: "ap", value: 1, when: { criticalWound: true } },
				],
			},
			createTarget([{ save: 4 }]),
		);

		expect(weapon.wounds.mean).toBe(1);
		expect(weapon.unsaved.mean).toBeCloseTo(4 / 6, 1);
	});

	it("is left for the wound rolls if every attack hits", () => {
		const { weapon } = fight({
			attacks: "4",
			skill: 2,
			strength: 8,
			effects: once("hit", "wound"),
		});

		const all = (5 / 6) ** 4;
		expect(weapon.hits.mean).toBeCloseTo(4 * (5 / 6) + 1 - all, 1);
		// It makes a difference there unless all four of them wound too.
		expect(weapon.wounds.mean).toBeCloseTo(
			(5 / 6) * weapon.hits.mean + all * (1 - all),
			1,
		);
	});

	it("isn't a critical hit with snap shooting", () => {
		const { weapon } = fight(
			{
				attacks: "1",
				keywords: ["SUSTAINED HITS 1"],
				effects: once("hit"),
			},
			createTarget(),
			{ snapShooting: true },
		);

		expect(weapon.hits.mean).toBe(1);
	});

	it("can follow a re-roll of the same roll", () => {
		const { weapon } = fight({
			attacks: "1",
			skill: 4,
			effects: [
				...once("hit"),
				{ type: "limitedReroll", value: 1, rolls: ["hit"] },
			],
		});
		expect(weapon.hits.mean).toBe(1);

		const always = fight({
			attacks: "2",
			skill: 4,
			effects: [...once("hit"), { type: "rerollHits", value: "failed" }],
		});
		// Both attacks hit, unless they both miss twice.
		expect(always.weapon.hits.mean).toBeCloseTo(2 - (1 / 4) ** 2, 1);
	});

	it.each([
		["D6", 6],
		["D3+1", 4],
		// The higher of two D3 is 22/9 on average.
		["2D3", 3 + 22 / 9],
	])("makes one dice of the damage the best it can be (%s)", (damage, best) => {
		const { weapon } = fight({ ...sure, damage, effects: once("damage") }, big);

		expect(weapon.damage.mean).toBeCloseTo((5 / 6) * best, 1);
	});

	it("isn't used for damage that destroys the model anyway", () => {
		const weapon = { strength: 8, keywords: ["TORRENT"], damage: "D3" };

		expect(
			fight({ ...weapon, effects: once("damage") }).weapon.damage.mean,
		).toBe(fight(weapon).weapon.damage.mean);
	});

	it("adds up with others for the same roll", () => {
		const effects = [...once("hit"), ...once("hit")];
		const { weapon } = fight({ attacks: "3", skill: 4, effects });

		// One of the three attacks still misses if all of them do.
		expect(weapon.hits.mean).toBeCloseTo(3 - 1 / 8, 1);
	});

	it("is one for each kind of roll if there's a rule for each", () => {
		const effects = [...once("hit"), ...once("wound")];
		const { weapon } = fight({ attacks: "2", skill: 4, effects });

		// One of the two attacks misses if both of them do.
		expect(weapon.hits.mean).toBeCloseTo(2 - 1 / 4, 1);
		expect(weapon.wounds.mean).toBeCloseTo((3 / 4) * (2 - 1 / 4) + 1 / 4, 1);
	});
});

describe("a re-roll of any roll", () => {
	const effects: Effect[] = [
		{
			type: "limitedReroll",
			value: 1,
			rolls: ["attacks", "hit", "wound", "damage"],
		},
	];
	const big = createTarget([{ models: 1, wounds: 100 }]);

	it("re-rolls a low number of attacks", () => {
		const { weapon } = fight(
			{ attacks: "D6", strength: 8, keywords: ["TORRENT"], effects },
			big,
		);

		// 1 to 3 are rolled again, since each attack is worth as much as a failed wound roll.
		expect(weapon.attacks.mean).toBeCloseTo((3 * 3.5 + 4 + 5 + 6) / 6, 1);
	});

	it("re-rolls the lowest of the dice", () => {
		const { weapon } = fight(
			{ count: 2, attacks: "D3", strength: 8, keywords: ["TORRENT"], effects },
			big,
		);

		// One of the two dice is a 1 five times out of nine, and gains 1 on average.
		expect(weapon.attacks.mean).toBeCloseTo(4 + 5 / 9, 1);
	});

	it("re-rolls one of the dice of the damage", () => {
		const { weapon } = fight(
			{
				attacks: "1",
				strength: 8,
				keywords: ["TORRENT"],
				damage: "2D6",
				effects: [
					{ type: "rerollWounds", value: "failed" },
					{ type: "limitedReroll", value: 1, rolls: ["damage"] },
				],
			},
			big,
		);

		// The lowest dice is a 1, 2 or 3 in 11, 9 and 7 out of 36 rolls.
		const gained = (11 * 2.5 + 9 * 1.5 + 7 * 0.5) / 36;
		expect(weapon.damage.mean).toBeCloseTo((35 / 36) * (7 + gained), 1);
	});

	it("is kept for the roll that gains most from it", () => {
		const { weapons } = fight(
			[
				{ id: "bolters", attacks: "20", effects },
				{ id: "lascannon", attacks: "1", strength: 8, damage: "6", effects },
			],
			big,
		);

		// The lascannon's hit roll comes before its wound roll, so both are covered.
		expect(weapons[0]?.hits.mean).toBeCloseTo(20 * (4 / 6), 1);
		expect(weapons[0]?.wounds.mean).toBeCloseTo(20 * (4 / 6) * (1 / 2), 1);
		expect(weapons[1]?.hits.mean).toBeCloseTo(1 - 1 / 9, 1);
	});

	it("isn't used for a die that replaced the roll", () => {
		const { weapon } = fight(
			{
				attacks: "1",
				keywords: ["TORRENT"],
				effects: [...effects, { type: "substituteWound", value: 4 }],
			},
			// The die wounds the models that go first, but the toughest ones count.
			createTarget([{ toughness: 3 }, { toughness: 8 }]),
		);

		expect(weapon.hits.mean).toBe(1);
		expect(weapon.wounds.mean).toBe(0);
	});
});

describe("a re-roll of one save", () => {
	const sure = { attacks: "1", strength: 8, keywords: ["TORRENT"] };
	const bolter = { ...sure, id: "bolter" };
	const lascannon = { ...sure, id: "lascannon", damage: "D6+1" };
	const once: Effect = { type: "limitedReroll", value: 1, rolls: ["save"] };
	const createModel = (wounds: number, ...effects: Effect[]) =>
		createTarget([{ models: 1, wounds, save: 4 }], { effects });

	it("gives one failed save another chance", () => {
		const { weapon } = fight({ ...bolter, attacks: "2" }, createModel(9, once));

		const unsaved = 5 / 12;
		const any = 1 - (1 - unsaved) ** 2;
		expect(weapon.unsaved.mean).toBeCloseTo(2 * unsaved - any / 2, 1);
	});

	it("is kept for the weapon that does the most damage", () => {
		const { weapons } = fight(
			[{ ...bolter, attacks: "3" }, lascannon],
			createModel(20, once),
		);

		expect(weapons[0]?.unsaved.mean).toBeCloseTo(3 * (5 / 12), 1);
		expect(weapons[1]?.unsaved.mean).toBeCloseTo((5 / 12) * (1 / 2), 1);
	});

	it("is used at once when that gives the last model a better chance", () => {
		const { weapons, slain } = fight([bolter, lascannon], createModel(1, once));

		// Either weapon kills it with a failed save. Kept, it could only help against one of them too.
		const unsaved = 5 / 12;
		expect(weapons[0]?.slain.mean).toBeCloseTo(unsaved / 2, 2);
		expect(slain.mean).toBeCloseTo(
			unsaved / 2 + // The bolter kills it despite the re-roll,
				(unsaved / 2) * unsaved + // or the lascannon once it's used,
				(1 - unsaved) * (unsaved / 2), // or the lascannon despite the re-roll.
			2,
		);
	});

	it("can't re-roll a save that was re-rolled already", () => {
		const always: Effect = { type: "rerollSaves", value: "failed" };

		expect(
			fight(bolter, createModel(9, always, once)).weapon.unsaved.mean,
		).toBe(fight(bolter, createModel(9, always)).weapon.unsaved.mean);
	});

	it("is available after a die was used for another save", () => {
		const die: Effect = { type: "substituteSave", value: 6 };
		const { weapon } = fight(
			{ ...bolter, attacks: "2" },
			createModel(1, die, once),
		);

		// The die passes the first save, and the re-roll helps with the second.
		expect(weapon.slain.mean).toBeCloseTo((5 / 6) ** 2 * (1 / 4), 2);
	});
});

describe("a save changed to a 6", () => {
	const sure = { attacks: "1", strength: 8, keywords: ["TORRENT"] };
	const bolter = { ...sure, id: "bolter", attacks: "3" };
	const lascannon = { ...sure, id: "lascannon", damage: "D6+1" };
	const once: Effect = { type: "changeToSix", value: 1, rolls: ["save"] };
	const createModel = (wounds: number, save: number, ...effects: Effect[]) =>
		createTarget([{ models: 1, wounds, save }], { effects });
	/** The chance that an attack wounds and isn't saved. */
	const unsaved = 5 / 12;

	it("stops one attack whose save failed", () => {
		const { weapon } = fight(
			{ ...bolter, attacks: "2" },
			createModel(9, 4, once),
		);

		const any = 1 - (1 - unsaved) ** 2;
		expect(weapon.unsaved.mean).toBeCloseTo(2 * unsaved - any, 1);
	});

	it("is kept for the weapon that does the most damage", () => {
		const { weapons } = fight([bolter, lascannon], createModel(20, 4, once));

		expect(weapons[0]?.unsaved.mean).toBeCloseTo(3 * unsaved, 1);
		expect(weapons[1]?.unsaved.mean).toBe(0);
	});

	it("isn't kept for a weapon that no save helps against", () => {
		const { weapons } = fight(
			[bolter, { ...lascannon, ap: 3 }],
			createModel(20, 4, once),
		);

		const any = 1 - (1 - unsaved) ** 3;
		expect(weapons[0]?.unsaved.mean).toBeCloseTo(3 * unsaved - any, 1);
		expect(weapons[1]?.unsaved.mean).toBeCloseTo(5 / 6, 1);
	});

	it("is used on a weaker weapon once a failed save would kill the last model", () => {
		const { weapons, slain } = fight(
			[bolter, lascannon],
			createModel(3, 4, once),
		);

		// The lascannon only kills the model if all three saves against the bolter failed.
		expect(weapons[0]?.slain.mean).toBe(0);
		expect(slain.mean).toBeCloseTo(unsaved ** 4, 2);
	});

	it("doesn't help against attacks that nothing can save", () => {
		const getUnsaved = (...effects: Effect[]) =>
			fight(sure, createModel(1, 7, ...effects)).weapon.unsaved.mean;
		expect(getUnsaved(once)).toBe(getUnsaved());

		// Everything that wounds is a critical wound.
		const { weapon } = fight(
			{ ...sure, strength: 1, keywords: ["TORRENT", "DEVASTATING WOUNDS"] },
			createModel(9, 4, once),
		);
		expect(weapon.unsaved.mean).toBeCloseTo(1 / 6, 1);
	});

	it("goes before Damage 0, which also works for Devastating Wounds", () => {
		const { weapon } = fight(
			{ ...sure, attacks: "2", keywords: ["TORRENT", "DEVASTATING WOUNDS"] },
			createModel(10, 4, { type: "zeroDamage", value: 1 }, once),
		);

		// Both attacks do nothing, unless both are Devastating Wounds.
		expect(weapon.damage.mean).toBeCloseTo(1 / 36, 2);
	});

	it("isn't used for a failed save whose attack does no damage anyway", () => {
		const { weapon } = fight(
			{ ...bolter, attacks: "2" },
			createModel(9, 4, { type: "zeroFirstUnsavedDamage", value: 1 }, once),
		);

		// The first one that gets through does nothing, and the 6 stops the second.
		expect(weapon.unsaved.mean).toBeCloseTo(1 - (1 - unsaved) ** 2, 1);
		expect(weapon.damage.mean).toBe(0);
	});

	it("comes after a die and a re-roll for other saves", () => {
		const { weapon } = fight(
			bolter,
			createModel(
				1,
				4,
				{ type: "substituteSave", value: 6 },
				{ type: "limitedReroll", value: 1, rolls: ["save"] },
				once,
			),
		);

		// The model only dies if all three attacks wound, and both saves without the die fail, one of them twice.
		expect(weapon.slain.mean).toBeCloseTo((5 / 6) ** 3 * (1 / 2) ** 3, 2);
	});
});

describe("mortal wounds of a rule", () => {
	const explosives = {
		id: "explosives",
		attacks: "6",
		mortalWounds: {
			name: "Explosives",
			results: [{ roll: 4, wounds: "1" }],
		},
	};
	/** One dice, which inflicts nothing on a 1, D3 mortal wounds on 2-5 and D3+3 on a 6. */
	const grenade = {
		id: "grenade",
		attacks: "1",
		mortalWounds: {
			name: "Grenade",
			results: [
				{ roll: 2, wounds: "D3" },
				{ roll: 6, wounds: "D3+3" },
			],
		},
	};
	const gun = { id: "gun", attacks: "1", strength: 8, keywords: ["TORRENT"] };

	it("are one for each dice that's high enough", () => {
		const { weapon } = fight(explosives);

		expect(weapon.attacks.mean).toBe(6);
		for (const step of [
			"hits",
			"wounds",
			"unsaved",
			"damage",
			"slain",
		] as const) {
			expect(weapon[step].mean).toBeCloseTo(3, 1);
		}
	});

	it("aren't attacks, so only Feel No Pain helps against them", () => {
		const target = createTarget([{ toughness: 12, save: 2, wounds: 3 }], {
			effects: [
				{ type: "hitRoll", value: -1 },
				{ type: "woundRoll", value: -1 },
				{ type: "attacks", value: -1 },
				{ type: "invulnerable", value: 2 },
				{ type: "halfDamage" },
				{ type: "zeroDamage", value: 2 },
				{ type: "zeroUnsavedDamage", value: 2 },
				{ type: "mortalFeelNoPain", value: 4 },
			],
		});

		expect(fight(explosives, target).weapon.damage.mean).toBeCloseTo(1.5, 1);
		expect(
			fight(explosives, target, { cover: true, snapShooting: true }).weapon
				.unsaved.mean,
		).toBeCloseTo(3, 1);
	});

	it("can have a limit", () => {
		const { weapon } = fight({
			...explosives,
			attacks: "14",
			mortalWounds: {
				name: "Crushing Impact",
				results: [{ roll: 2, wounds: "1" }],
				max: 6,
			},
		});

		expect(weapon.damage.chances[6]).toBeCloseTo(1, 2);
		expect(weapon.damage.chances).toHaveLength(7);
	});

	it("go to the characters last", () => {
		const { groups } = fight(
			explosives,
			createTarget([
				{ id: "leader", models: 1, wounds: 5, character: true, attached: true },
				{ id: "squad", models: 6 },
			]),
		);

		expect(groups.map(({ damage }) => damage.mean)).toEqual([
			0,
			expect.closeTo(3, 1),
		]);
	});

	it("don't use up what the sides have for attacks", () => {
		const target = createTarget([{ models: 1, wounds: 20, save: 4 }], {
			effects: [{ type: "limitedReroll", value: 1, rolls: ["save"] }],
		});
		const { weapons } = fight([explosives, gun], target);

		expect(weapons[1]?.unsaved.mean).toBeCloseTo((5 / 12) * (1 / 2), 1);
	});

	it("can depend on what the dice rolls", () => {
		const { weapon } = fight(grenade);

		expect(weapon.attacks.mean).toBe(1);
		expect(weapon.damage.mean).toBeCloseTo((4 / 6) * 2 + (1 / 6) * 5, 1);
		// A 1, then one of D3 on 2-5, and one of D3+3 on a 6.
		expect(weapon.damage.chances[0]).toBeCloseTo(1 / 6, 1);
		expect(weapon.damage.chances[3]).toBeCloseTo((4 / 6) * (1 / 3), 1);
		expect(weapon.damage.chances[6]).toBeCloseTo((1 / 6) * (1 / 3), 1);
		expect(weapon.damage.chances).toHaveLength(7);
	});

	it("can roll a dice for each enemy model", () => {
		const mortalWounds = {
			name: "Swarm",
			results: [{ roll: 6, wounds: "1" }],
			isPerTarget: true,
		};
		const { weapon } = fight(
			{ attacks: "1", mortalWounds },
			createTarget([{ models: 12 }]),
		);

		expect(weapon.attacks.mean).toBe(12);
		expect(weapon.damage.mean).toBeCloseTo(2, 1);
	});

	it("can go to a character with Precision", () => {
		const { groups } = fight(
			{ ...explosives, keywords: ["PRECISION"] },
			createTarget([
				{ id: "leader", models: 1, wounds: 9, character: true, attached: true },
				{ id: "squad", models: 6 },
			]),
		);

		expect(groups[0]?.damage.mean).toBeCloseTo(3, 1);
	});

	describe("that need an attack to hit", () => {
		const after = {
			...grenade,
			mortalWounds: { ...grenade.mortalWounds, hitBy: ["bow", "gun"] },
		};
		const bow = { id: "bow", attacks: "1", skill: 5 };

		it("are only rolled once one has", () => {
			const { weapons } = fight([bow, after]);

			expect(weapons[1]?.attacks.mean).toBeCloseTo(2 / 6, 1);
			expect(weapons[1]?.damage.mean).toBeCloseTo(
				(2 / 6) * ((4 / 6) * 2 + (1 / 6) * 5),
				1,
			);
		});

		it("can come after any of several weapons", () => {
			expect(fight([bow, gun, after]).weapons[2]?.attacks.mean).toBe(1);
		});

		it("don't count the hits of other weapons, or of other rules", () => {
			const { weapons } = fight([explosives, { ...gun, id: "pistol" }, after]);

			expect(weapons[2]?.attacks.mean).toBe(0);
		});
	});
});

describe("characteristics that take the place of others", () => {
	it("are what the modifiers change", () => {
		const effects: Effect[] = [
			{ type: "newSkill", value: 4 },
			{ type: "newAttacks", value: 12 },
			{ type: "attacks", value: 1 },
			{ type: "skill", value: 1 },
		];
		const { weapon } = fight({ attacks: "D6", skill: 6, effects });

		expect(weapon.attacks.mean).toBe(13);
		expect(weapon.hits.mean).toBeCloseTo(13 * (4 / 6), 0);
	});

	it("can have their dice re-rolled below the average", () => {
		const effects: Effect[] = [{ type: "rerollAttacks", value: "failed" }];
		const getAttacks = (attacks: string) =>
			fight({ attacks, effects }).weapon.attacks;

		// A D6 that's re-rolled on 1-3: half of the time 5 on average, and 3.5 otherwise.
		expect(getAttacks("D6").mean).toBeCloseTo(4.25, 1);
		expect(getAttacks("D6+3").mean).toBeCloseTo(7.25, 1);
		expect(getAttacks("D6").chances[1]).toBeCloseTo(1 / 12, 1);
		expect(getAttacks("4").mean).toBe(4);
	});

	it("are only for the weapons that they're about", () => {
		const weapon = "NON-ONE SHOT";
		const effects: Effect[] = [
			{ type: "newAttacks", value: 12, when: { weapon } },
		];

		expect(fight({ effects }).weapon.attacks.mean).toBe(12);
		expect(fight({ effects, keywords: ["ONE SHOT"] }).weapon.attacks.mean).toBe(
			6,
		);
	});

	it("don't make weapons roll to hit that don't", () => {
		const effects: Effect[] = [{ type: "newSkill", value: 6 }];
		const { weapon } = fight({ effects, keywords: ["TORRENT"] });

		expect(weapon.hits.mean).toBe(6);
	});
});

describe("rules that are only for critical wounds", () => {
	const onCriticalWounds = { criticalWound: true } as const;
	const precision: Effect = {
		type: "keyword",
		value: "PRECISION",
		when: onCriticalWounds,
	};
	const squad = createTarget([
		{ id: "squad", models: 5 },
		{ id: "captain", models: 1, wounds: 5, character: true },
	]);

	it.each([
		{ type: "ap", value: 1, unsaved: 4 / 6 },
		{ type: "newAp", value: 3, unsaved: 1 },
	] as const)(
		"change nothing but their AP ($type)",
		({ unsaved, ...effect }) => {
			const { weapon } = fight(
				{
					attacks: "12",
					keywords: ["TORRENT"],
					effects: [{ ...effect, when: onCriticalWounds }],
				},
				createTarget([{ save: 4 }]),
			);

			expect(weapon.wounds.mean).toBeCloseTo(6, 1);
			expect(weapon.unsaved.mean).toBeCloseTo(4 * (3 / 6) + 2 * unsaved, 1);
		},
	);

	it("don't help hits that wound automatically", () => {
		const { weapon } = fight(
			{
				keywords: ["LETHAL HITS"],
				effects: [{ type: "ap", value: 1, when: onCriticalWounds }],
			},
			createTarget([{ save: 4 }]),
		);

		// One of the four hits wounds by itself, and the others roll.
		expect(weapon.unsaved.mean).toBeCloseTo(
			3 / 6 + 3 * ((2 / 6) * (3 / 6) + (1 / 6) * (4 / 6)),
			1,
		);
	});

	it.each([[[]], [["DEVASTATING WOUNDS"]]])(
		"let only those pick out a character with Precision (%j)",
		(keywords) => {
			// Without a Ballistic Skill, every attack hits.
			const { groups } = fight(
				{ skill: undefined, keywords, effects: [precision] },
				squad,
			);

			expect(groups[0]?.slain.mean).toBeCloseTo(2, 1);
			expect(groups[1]?.damage.mean).toBeCloseTo(1, 1);
		},
	);

	it("leave the defender its re-roll of a save", () => {
		// With Strength 1, every wound is a critical one.
		const { weapon } = fight(
			{
				strength: 1,
				attacks: "1",
				keywords: ["TORRENT"],
				effects: [{ type: "ap", value: 1, when: onCriticalWounds }],
			},
			createTarget([{ save: 4 }], {
				effects: [{ type: "limitedReroll", value: 1, rolls: ["save"] }],
			}),
		);

		expect(weapon.unsaved.mean).toBeCloseTo((1 / 6) * (4 / 6) ** 2, 2);
	});
});

describe("Damage 0", () => {
	const sure = { attacks: "1", strength: 8, keywords: ["TORRENT"] };
	const bolter = { ...sure, id: "bolter", attacks: "3" };
	const lascannon = { ...sure, id: "lascannon", damage: "D6+1" };
	const once: Effect = { type: "zeroUnsavedDamage", value: 1 };
	const createGhostkeel = (effect: Effect, wounds = 10) =>
		createTarget([{ models: 1, wounds, save: 4 }], { effects: [effect] });

	it("is chosen once a save fails, for the weapon that does the most damage", () => {
		const { weapons } = fight([bolter, lascannon], createGhostkeel(once));

		// One attack wounds and isn't saved with a chance of 5/12.
		expect(weapons[0]?.damage.mean).toBeCloseTo(3 * (5 / 12), 1);
		expect(weapons[1]?.unsaved.mean).toBeCloseTo(5 / 12, 1);
		expect(weapons[1]?.damage.mean).toBe(0);
	});

	describe("is used on a weaker weapon", () => {
		it("once a failed save would kill the last model", () => {
			const { weapons, slain } = fight(
				[bolter, lascannon],
				createGhostkeel(once, 3),
			);

			// The lascannon only kills the model if all three saves against the bolter failed.
			expect(weapons[0]?.slain.mean).toBe(0);
			expect(slain.mean).toBeCloseTo((5 / 12) ** 4, 2);
		});

		it("only to save the last model", () => {
			const target = createTarget([{ models: 2, wounds: 2, save: 4 }], {
				effects: [once],
			});
			const { weapons } = fight(
				[{ ...bolter, attacks: "4" }, lascannon],
				target,
			);

			// Two failed saves kill the first model, but the second one never dies to the bolter.
			const none = (7 / 12) ** 4;
			const one = 4 * (5 / 12) * (7 / 12) ** 3;
			expect(weapons[0]?.slain.mean).toBeCloseTo(1 - none - one, 2);
			expect(weapons[0]?.slain.chances[2]).toBeUndefined();
		});
	});

	it("is kept when that gives the last model a better chance, even if the attack likely kills it", () => {
		// Damage 0 against a D3 saves the model 2 times in 3, but it's left with a 6+ save against the lascannon.
		const gun = { ...sure, id: "gun", damage: "D3" };
		const { weapons, slain } = fight(
			[gun, { ...lascannon, ap: 2 }],
			createGhostkeel(once, 2),
			{},
			100_000,
		);

		expect(weapons[0]?.slain.mean).toBeCloseTo((5 / 12) * (2 / 3), 2);
		expect(weapons[1]?.slain.mean).toBe(0);
		expect(slain.mean).toBeCloseTo((5 / 12) * (2 / 3), 2);
	});

	it("is used for the first save that fails with some rules", () => {
		const target = createGhostkeel({
			type: "zeroFirstUnsavedDamage",
			value: 1,
		});
		const { weapons } = fight(
			[
				{ ...sure, id: "bolter" },
				{ ...sure, id: "lascannon", damage: "D6+1" },
			],
			target,
		);

		// The lascannon only does damage if the bolter's save failed first, which is a chance of 5/12 for each.
		expect(weapons[0]?.damage.mean).toBe(0);
		expect(weapons[1]?.damage.mean).toBeCloseTo((5 / 12) ** 2 * 4.5, 1);
	});

	it("works on a Devastating Wound, unless the rule needs a failed save", () => {
		// Everything that wounds is a critical wound.
		const spear = {
			...sure,
			strength: 1,
			damage: "3",
			keywords: ["TORRENT", "DEVASTATING WOUNDS"],
		};
		const attack = (type: "zeroDamage" | "zeroUnsavedDamage") =>
			fight(spear, createGhostkeel({ type, value: 1 })).weapon;

		expect(attack("zeroDamage").unsaved.mean).toBeCloseTo(1 / 6, 1);
		expect(attack("zeroDamage").damage.mean).toBe(0);
		expect(attack("zeroUnsavedDamage").damage.mean).toBeCloseTo(3 / 6, 1);
	});

	it("uses the rules that need a failed save first, and keeps the others", () => {
		const target = createTarget([{ models: 1, wounds: 10 }], {
			effects: [{ type: "zeroDamage", value: 1 }, once],
		});
		const { weapon } = fight(
			{ ...sure, attacks: "2", keywords: ["TORRENT", "DEVASTATING WOUNDS"] },
			target,
		);

		// Both attacks do nothing, unless both are Devastating Wounds.
		expect(weapon.damage.mean).toBeCloseTo(1 / 36, 2);
	});

	it("is available again in every activation", () => {
		const fightOnce = simulate({
			attack: {
				weapons: [createWeapon({ ...sure, damage: "3" })],
				situation: SITUATION,
			},
			target: createGhostkeel(once),
		});

		expect(fightOnce.damage.mean).toBe(0);
	});
});

describe("weapon order", () => {
	it("leaves nothing for later weapons once the unit is destroyed", () => {
		const target = createTarget([{ models: 1 }]);
		const { weapons, destroyed } = fight(
			[
				{ id: "first", attacks: "60" },
				{ id: "second", attacks: "6" },
			],
			target,
		);

		expect(destroyed).toBeCloseTo(1, 3);
		expect(weapons[1]?.idle).toBeCloseTo(1, 3);
		expect(weapons[1]?.damage.mean).toBeCloseTo(0, 3);
		expect(weapons[1]?.hits.mean).toBeCloseTo(4, 1);
	});

	it("adds up every step of every weapon", () => {
		const result = fight([
			{ id: "first", attacks: "D6" },
			{ id: "second", attacks: "2D3" },
		]);
		const [first, second] = result.weapons;
		if (!first || !second) throw new Error("Both weapons need a result.");

		for (const step of ["attacks", "hits", "wounds", "unsaved"] as const) {
			expect(result[step].mean).toBeCloseTo(
				first[step].mean + second[step].mean,
				6,
			);
		}
		// The fewest attacks are a 1 on the D6 and two 1s on the D3s.
		expect(result.attacks.chances[2]).toBe(0);
		expect(result.attacks.chances[3]).toBeCloseTo(1 / 6 / 9, 2);
	});
});

describe("huge fights", () => {
	const getFight = (attacks: string, count: number) => ({
		attack: {
			weapons: [createWeapon({ attacks, count })],
			situation: SITUATION,
		},
		target: createTarget([{ models: 10 }]),
	});

	it("plays out normal fights 10,000 times", () => {
		expect(getRuns(getFight("D6", 20))).toBe(10_000);
		expect(simulate(getFight("2", 10)).runs).toBe(10_000);
	});

	it("plays out huge fights less often, but often enough", () => {
		const huge = getFight("99D6+99", 99);

		expect(getRuns(huge)).toBe(500);
		expect(getRuns(getFight("2", 999))).toBeLessThan(10_000);
		expect(getRuns(getFight("2", 999), 10_000, 3)).toBeLessThan(
			getRuns(getFight("2", 999)),
		);
	});
});
