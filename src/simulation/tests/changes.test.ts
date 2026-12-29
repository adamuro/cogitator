import { describe, expect, test } from "@jest/globals";
import { ChangePlan, type Upcoming } from "../changes";
import type { LimitedChange, LimitedRoll } from "../effects";
import { resolveWeapon } from "../resolve";
import { createTarget, createWeapon, SITUATION } from "./fixtures";

/* The expected worths are worked out by hand, like in the simulation tests. */

type WeaponOptions = Parameters<typeof createWeapon>[0];

/** Plans the uses of a rule against models with 10 wounds and no save, whose attackers hit and wound on a 4+. */
function plan(
	type: LimitedChange,
	rolls: LimitedRoll[],
	count: number,
	...weapons: WeaponOptions[]
) {
	const wounds = 10;
	const target = createTarget([{ wounds }]);
	const changes = new ChangePlan(
		{ type, rolls, count },
		weapons.map((weapon) =>
			resolveWeapon(createWeapon({ skill: 4, ...weapon }), SITUATION, target),
		),
		0,
		wounds,
		() => true,
	);
	return (upcoming: Upcoming, left = count) =>
		changes.getWorth(0, upcoming, left);
}

describe("what one more use of a rule is worth", () => {
	test("is the chance that there's something to change, and what that gains", () => {
		const getWorth = plan("changeToSix", ["hit"], 1, {});

		// A hit is worth half a wound.
		expect(getWorth({ attacks: 1 })).toBeCloseTo((1 / 2) * (1 / 2));
		expect(getWorth({ attacks: 2 })).toBeCloseTo((3 / 4) * (1 / 2));
		expect(getWorth({ hits: 2 })).toBe(0);
	});

	test("includes a success that becomes a critical one if nothing fails", () => {
		const keywords = ["SUSTAINED HITS 1"];
		const getWorth = plan("changeToSix", ["hit"], 1, { skill: 2, keywords });

		// A critical hit is worth two hits, each of them half a wound.
		const anyMiss = 1 - (5 / 6) ** 2;
		const allCritical = (1 / 6) ** 2;
		expect(getWorth({ attacks: 2 })).toBeCloseTo(
			anyMiss + (1 - anyMiss - allCritical) * (1 / 2),
		);
	});

	test("is as much as the best of the later weapons if it's kept for that one", () => {
		const axe = { attacks: "1", damage: "6" };
		const getWorth = plan("changeToSix", ["hit"], 2, {}, axe);

		// The axe misses half of the time, and a hit is worth 3 wounds.
		expect(getWorth({ attacks: 2 }, 1)).toBeCloseTo((1 / 2) * 3);
		// It only needs one of two uses, so the other one is for the first weapon.
		expect(getWorth({ attacks: 2 }, 2)).toBeCloseTo((3 / 4) * (1 / 2));
	});

	test("allows for the choice between damage rolls that are made one at a time", () => {
		const getWorth = plan("changeToSix", ["damage"], 1, { damage: "D6" });

		expect(getWorth({ unsaved: 1 })).toBeCloseTo(6 - 3.5);
		// The first one is only changed if it's a 1, 2 or 3, because the second one gains 2.5 on average.
		expect(getWorth({ unsaved: 2 })).toBeCloseTo(
			(5 + 4 + 3) / 6 + (1 / 2) * 2.5,
		);
	});

	test("is about the lowest dice of the damage", () => {
		const getWorth = plan("changeToSix", ["damage"], 1, { damage: "2D3" });

		// The lower one of two D3 is 14/9 on average, and a 6 makes it a 3.
		expect(getWorth({ unsaved: 1 })).toBeCloseTo(3 - 14 / 9);
	});

	test("is about the damage once it's re-rolled", () => {
		const effects = [{ type: "rerollDamage", value: "failed" } as const];
		const weapon = { damage: "D6", effects };

		// A 1, 2 or 3 is rolled again, and what's left is 4.25 on average.
		expect(
			plan("changeToSix", ["damage"], 1, weapon)({ unsaved: 1 }),
		).toBeCloseTo(6 - 4.25);
		expect(
			plan("limitedReroll", ["damage"], 1, weapon)({ unsaved: 1 }),
		).toBeCloseTo(0);
	});
});
