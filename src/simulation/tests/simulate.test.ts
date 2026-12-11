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
