import { describe, expect, test } from "@jest/globals";
import { type Attacker, simulateSequence } from "../sequence";
import { simulate } from "../simulate";
import type { Fight, Target } from "../types";
import { createTarget, createWeapon, SITUATION } from "./fixtures";

type WeaponOptions = Parameters<typeof createWeapon>[0];

/** A weapon that always hits and wounds, against targets that it's twice as strong as, on anything but a 1. */
const SURE: WeaponOptions = { strength: 8, keywords: ["TORRENT"] };

function createFight(target: Target, ...weapons: WeaponOptions[]): Fight {
	return {
		attack: { weapons: weapons.map(createWeapon), situation: SITUATION },
		target,
	};
}

/** Units with one weapon each that attack the same target. */
function createAttackers(
	target: Target,
	...weapons: WeaponOptions[]
): Attacker[] {
	return weapons.map((weapon) => ({ fight: createFight(target, weapon) }));
}

describe("units that attack one after the other", () => {
	test("add up to what they do on their own while there's enough to attack", () => {
		const target = createTarget([{ models: 40 }]);
		const weapons = [{ attacks: "10" }, { attacks: "6", strength: 8 }];
		const { total, after } = simulateSequence(
			createAttackers(target, ...weapons),
		);
		const [first, second] = weapons.map((weapon) =>
			simulate(createFight(target, weapon)),
		);

		expect(total.weapons.map(({ id }) => id)).toEqual(["0", "1"]);
		expect(total.weapons[1]?.slain.mean).toBeCloseTo(
			second?.slain.mean ?? 0,
			1,
		);
		// The first one does exactly the same, so that the numbers next to each other agree.
		expect(total.weapons[0]?.slain).toEqual(first?.slain);
		expect(after.slain[0]).toEqual(first?.slain);
		expect(after.destroyed[0]).toBe(first?.destroyed);
		expect(after.slain[1]?.mean).toBeCloseTo(total.slain.mean, 5);
		expect(total.attacks.mean).toBe(16);
	});

	test("attack what the ones before have left", () => {
		// Each of them kills a model with five wounds out of six.
		const target = createTarget([{ models: 2 }]);
		const { total, after } = simulateSequence(
			createAttackers(
				target,
				{ ...SURE, attacks: "1" },
				{ ...SURE, attacks: "1" },
				{ ...SURE, attacks: "1" },
			),
		);

		expect(after.destroyed[0]).toBe(0);
		expect(after.destroyed[1]).toBeCloseTo((5 / 6) ** 2, 1);
		expect(after.destroyed[2]).toBeCloseTo(
			(5 / 6) ** 2 + 2 * (5 / 6) ** 2 * (1 / 6),
			1,
		);
		expect(total.destroyed).toBe(after.destroyed[2]);
		expect(total.slain.mean).toBeLessThanOrEqual(2);
	});

	test("don't attack a target that's destroyed", () => {
		const target = createTarget([{ models: 1, toughness: 1 }]);
		const { total } = simulateSequence(
			createAttackers(
				target,
				{ ...SURE, attacks: "20" },
				{ ...SURE, attacks: "4" },
			),
		);
		const [first, second] = total.weapons;

		expect(first?.idle).toBe(0);
		expect(second?.idle).toBeCloseTo(1, 2);
		expect(second?.attacks.mean).toBeCloseTo(0, 2);
		expect(total.destroyed).toBeCloseTo(1, 2);
	});

	test("can have weapons that depend on the models that are left", () => {
		const target = createTarget([{ models: 10, toughness: 1 }]);
		const blast = { attacks: "1", keywords: ["TORRENT", "BLAST 5"] };
		const { total } = simulateSequence(createAttackers(target, blast, blast));
		const [first, second] = total.weapons;

		expect(first?.attacks.mean).toBe(11);
		// Eleven attacks leave between five and nine models only some of the time.
		expect(second?.attacks.mean).toBeLessThan(6);
	});

	test("can include some that can't attack", () => {
		const target = createTarget();
		const [attacker] = createAttackers(target, { attacks: "6" });
		const { total, after } = simulateSequence([null, attacker ?? null, null]);

		expect(total.weapons).toHaveLength(3);
		expect(total.weapons[1]?.attacks.mean).toBe(6);
		expect(after.slain[0]?.mean).toBe(0);
		expect(after.slain[2]?.mean).toBe(after.slain[1]?.mean);
	});

	test("give the same result each time", () => {
		const attackers = createAttackers(
			createTarget(),
			{ attacks: "2D6" },
			{ attacks: "D6" },
		);

		expect(simulateSequence(attackers)).toEqual(simulateSequence(attackers));
	});
});

describe("what can only be used a few times", () => {
	const getDamage = (attackers: Attacker[]) =>
		simulateSequence(attackers).total.weapons.map(({ damage }) => damage.mean);

	test("has to last the defender for all of the units", () => {
		const attack = { ...SURE, attacks: "6" };
		const unprotected = createTarget([{ models: 40 }]);
		const target = createTarget([
			{ models: 40, effects: [{ type: "zeroDamage", value: 1 }] },
		]);
		const getTotal = (other: Target) =>
			simulateSequence(createAttackers(other, attack, attack)).total.damage
				.mean;

		// One of the attacks does nothing, rather than one of each unit.
		expect(getTotal(unprotected) - getTotal(target)).toBeCloseTo(1, 1);
	});

	test("is kept for the unit that it's worth most against", () => {
		const target = createTarget([
			{
				models: 3,
				wounds: 10,
				effects: [{ type: "zeroUnsavedDamage", value: 1 }],
			},
		]);
		const weak = { ...SURE, attacks: "1", damage: "1" };
		const strong = { ...SURE, attacks: "1", damage: "8" };

		const [first, second] = getDamage(createAttackers(target, weak, strong));
		expect(first).toBeCloseTo(5 / 6, 1);
		expect(second).toBe(0);

		const [before, after] = getDamage(createAttackers(target, strong, weak));
		expect(before).toBe(0);
		// It's only left for the weak one if the strong one didn't wound.
		expect(after).toBeCloseTo((5 / 6) ** 2, 1);
	});

	test("is used when the last model would die without it", () => {
		const target = createTarget([
			{
				models: 1,
				wounds: 2,
				effects: [{ type: "zeroDamage", value: 1 }],
			},
		]);
		const { after } = simulateSequence(
			createAttackers(
				target,
				{ ...SURE, attacks: "1", damage: "2" },
				{ ...SURE, attacks: "1", damage: "2" },
			),
		);

		// The first attack never gets through, so both of them have to wound.
		expect(after.destroyed[0]).toBe(0);
		expect(after.destroyed[1]).toBeCloseTo((5 / 6) ** 2, 1);
	});

	test("can be the failed saves that it changes to a 6", () => {
		const target = createTarget([
			{
				models: 40,
				save: 4,
				effects: [{ type: "changeToSix", value: 1, rolls: ["save"] }],
			},
		]);
		const { total } = simulateSequence(
			createAttackers(
				target,
				{ ...SURE, attacks: "10" },
				{ ...SURE, attacks: "10" },
			),
		);

		// Only one of the 20 attacks, rather than one of each unit.
		expect(total.damage.mean).toBeCloseTo(20 * (5 / 12) - 1, 1);
	});

	test("is each attacker's own", () => {
		const target = createTarget([{ models: 40 }]);
		const weapon: WeaponOptions = {
			attacks: "6",
			effects: [{ type: "limitedReroll", value: 1, rolls: ["hit"] }],
		};
		const alone = simulate(createFight(target, weapon)).weapons[0];
		const [first, second] = simulateSequence(
			createAttackers(target, weapon, weapon),
		).total.weapons;

		expect(alone?.hits.mean).toBeGreaterThan(4.5);
		expect(first?.hits.mean).toBeCloseTo(alone?.hits.mean ?? 0, 1);
		expect(second?.hits.mean).toBeCloseTo(alone?.hits.mean ?? 0, 1);
	});

	test("includes the dice that an attacker has for one of its rolls", () => {
		const target = createTarget([{ models: 40 }]);
		const weapon: WeaponOptions = {
			attacks: "1",
			effects: [{ type: "substituteHit", value: 6 }],
		};
		// The second weapon is better, but it belongs to another unit.
		const { total } = simulateSequence(
			createAttackers(target, weapon, { ...weapon, strength: 8 }),
		);

		expect(total.weapons[0]?.hits.mean).toBe(1);
		expect(total.weapons[1]?.hits.mean).toBe(1);
	});
});

describe("what only works against one of the units", () => {
	const open = createTarget([{ models: 10, wounds: 3, save: 3 }]);
	const covered: Target = { ...open, effects: [{ type: "ap", value: -1 }] };

	function createGuarded(...weapons: WeaponOptions[]): Attacker[] {
		return weapons.map((weapon) => ({
			fight: createFight(covered, weapon),
			unguarded: createFight(open, weapon),
		}));
	}

	test("is used where it saves the most wounds", () => {
		const weak = { attacks: "4", ap: 1 };
		const strong = { attacks: "10", ap: 1, damage: "3" };

		expect(simulateSequence(createGuarded(weak, strong, weak)).guarded).toEqual(
			[1],
		);
		expect(simulateSequence(createGuarded(strong, weak)).guarded).toEqual([0]);
		// Without any AP it makes no difference.
		expect(
			simulateSequence(createGuarded({ attacks: "20" }, weak)).guarded,
		).toEqual([1]);
	});

	test("is used against the first one if they're all the same", () => {
		const weapon = { attacks: "6", ap: 1, damage: "2" };

		expect(
			simulateSequence(createGuarded(weapon, weapon, weapon)).guarded,
		).toEqual([0]);
	});

	test("only helps against that one", () => {
		const weapon = { attacks: "6", ap: 2 };
		const { total } = simulateSequence(createGuarded(weapon, weapon));
		const unsaved = total.weapons.map(({ unsaved }) => unsaved.mean);

		// Two thirds of the attacks hit, half of those wound.
		expect(unsaved[0]).toBeCloseTo(2 * (3 / 6), 1);
		expect(unsaved[1]).toBeCloseTo(2 * (4 / 6), 1);
	});

	test("can be used once while they shoot and once while they fight", () => {
		const shooting = { attacks: "6", ap: 1 };
		const fighting: WeaponOptions = { ...shooting, type: "melee" };

		expect(
			simulateSequence(createGuarded(shooting, shooting, fighting, fighting))
				.guarded,
		).toEqual([0, 2]);
		expect(simulateSequence(createGuarded(shooting, fighting)).guarded).toEqual(
			[0, 1],
		);
	});

	test("doesn't count for units that it makes no difference to", () => {
		const [other] = createAttackers(open, { attacks: "6" });
		const attackers = createGuarded({ attacks: "6", ap: 1 });

		expect(
			simulateSequence([other ?? null, ...attackers, null]).guarded,
		).toEqual([1]);
	});
});
