import { describe, expect, it } from "@jest/globals";
import { getRuns, simulate } from "../simulate";
import { SITUATION, createTarget, createWeapon, fight } from "./fixtures";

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
