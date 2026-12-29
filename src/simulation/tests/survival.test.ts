import { describe, expect, it } from "@jest/globals";
import type { Effect } from "../effects";
import { resolveWeapon } from "../resolve";
import { simulate } from "../simulate";
import { type Resources, Survival } from "../survival";
import type { Target } from "../types";
import { createTarget, createWeapon, SITUATION } from "./fixtures";

/* The expected chances are worked out by hand, like in the simulation tests. */

type WeaponOptions = Parameters<typeof createWeapon>[0];

// Every attack wounds on a 2+, unless told otherwise.
const sure = { attacks: "1", strength: 8, keywords: ["TORRENT"] };
const bolter = { ...sure, id: "bolter" };
const lascannon = { ...sure, id: "lascannon", damage: "D6+1" };

const NONE: Resources = {
	save: 0,
	rerollSave: 0,
	sixSave: 0,
	zeroDamage: 0,
	zeroUnsavedDamage: 0,
	zeroFirstUnsavedDamage: 0,
};
const ONCE: Resources = { ...NONE, zeroUnsavedDamage: 1 };
const DIE: Resources = { ...NONE, save: 1 };

function createModel(wounds: number, save: number, effects: Effect[]) {
	return createTarget([{ models: 1, wounds, save }], { effects });
}

function createSurvival(
	weapons: WeaponOptions[],
	target: Target,
	limits: Resources,
) {
	const resolved = weapons.map((weapon) =>
		resolveWeapon(createWeapon(weapon), SITUATION, target),
	);
	return new Survival(resolved, 0, target.groups[0]?.wounds ?? 0, limits);
}

describe("Damage 0 for a failed save", () => {
	const target = createModel(3, 4, [{ type: "zeroUnsavedDamage", value: 1 }]);
	const survival = createSurvival(
		[{ ...bolter, attacks: "3" }, lascannon],
		target,
		ONCE,
	);
	const getGain = (wounds: number, failed: number, mortals = 0) =>
		survival.getGain(0, "zeroUnsavedDamage", wounds, ONCE, {
			saves: 0,
			failed,
			mortals,
		});

	it("is worth the chance that the lascannon doesn't kill the model, when the attack would", () => {
		expect(getGain(1, 0)).toBeCloseTo(1 - (5 / 6) * (1 / 2));
	});

	it("is better kept against an attack that doesn't kill", () => {
		// Kept, it saves the model from the lascannon, which kills it with 3 wounds left if it rolls at least 3.
		expect(getGain(3, 0)).toBeCloseTo(-(5 / 12) * (5 / 6));
	});

	it("makes no difference when the model is left with 1 wound either way", () => {
		expect(getGain(3, 2)).toBeCloseTo(0);
	});

	it("allows for the Devastating Wounds that are still to come", () => {
		const target = createModel(2, 4, [{ type: "zeroUnsavedDamage", value: 1 }]);
		const survival = createSurvival(
			[
				{ ...bolter, keywords: [...sure.keywords, "DEVASTATING WOUNDS"] },
				lascannon,
			],
			target,
			ONCE,
		);
		const getGain = (mortals: number) =>
			survival.getGain(0, "zeroUnsavedDamage", 2, ONCE, {
				saves: 0,
				failed: 0,
				mortals,
			});

		expect(getGain(0)).toBeCloseTo(-(5 / 12));
		expect(getGain(1)).toBeCloseTo(7 / 12);
	});

	it("allows for the mortal wounds of a rule that comes later", () => {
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
		const survival = createSurvival([bolter, grenade], target, ONCE);

		// With 3 wounds left, only three of D3 or a 6 kill the model. With 2, so do two of D3.
		expect(
			survival.getGain(0, "zeroUnsavedDamage", 3, ONCE, {
				saves: 0,
				failed: 0,
				mortals: 0,
			}),
		).toBeCloseTo((4 / 6) * (1 / 3));
	});
});

describe("Damage 0 for a Devastating Wound", () => {
	const ANY: Resources = { ...NONE, zeroDamage: 1 };
	const keywords = ["TORRENT", "DEVASTATING WOUNDS"];
	const none = { saves: 0, failed: 0, mortals: 0 };

	it("is used or kept like for a failed save", () => {
		const target = createModel(3, 4, [{ type: "zeroDamage", value: 1 }]);
		const survival = createSurvival(
			[{ ...bolter, keywords }, lascannon],
			target,
			ANY,
		);
		const getGain = (wounds: number, mortals = 0) =>
			survival.getGain(
				0,
				"zeroDamage",
				wounds,
				ANY,
				{ ...none, mortals },
				true,
			);

		expect(getGain(1)).toBeCloseTo(1 - (5 / 6) * (1 / 2));
		expect(getGain(3)).toBeCloseTo(-(5 / 12) * (5 / 6));
		// With one more to come, the model is left with 1 wound either way.
		expect(getGain(2, 1)).toBeCloseTo(0);
	});

	it.each([
		// Kept, it always saves the model from the lascannon, or only if that isn't a critical wound.
		["zeroDamage", 1],
		["zeroUnsavedDamage", 5 / 6],
	] as const)("is only possible with some rules (%s)", (type, kept) => {
		const target = createModel(3, 4, [{ type, value: 1 }]);
		const limits: Resources = { ...NONE, [type]: 1 };
		const survival = createSurvival(
			[bolter, { ...lascannon, keywords }],
			target,
			limits,
		);

		// Used on the bolter, the model loses 3 wounds to the lascannon if it rolls at least a 2 for the damage.
		const used = 1 - (1 / 6 + (4 / 6) * (1 / 2)) * (5 / 6);
		expect(survival.getGain(0, type, 3, limits, none)).toBeCloseTo(used - kept);
	});

	it("allows for rules that reduce the damage", () => {
		const getChance = (effects: Effect[]) =>
			createSurvival(
				[{ ...sure, strength: 1, damage: "3", keywords }],
				createModel(3, 2, effects),
				NONE,
			).getChance(3, NONE);

		// The weapon only wounds on a 6.
		expect(getChance([])).toBeCloseTo(5 / 6);
		expect(getChance([{ type: "damage", value: -1 }])).toBeCloseTo(1);
		expect(getChance([{ type: "halfDamage" }])).toBeCloseTo(1);
	});
});

describe("a die for a save", () => {
	it("is better kept when the save will likely succeed and the lascannon is next", () => {
		const target = createModel(1, 2, [{ type: "substituteSave", value: 6 }]);
		const survival = createSurvival(
			[bolter, { ...lascannon, ap: 4 }],
			target,
			DIE,
		);
		const gain = survival.getGain(0, "save", 1, DIE, {
			saves: 0,
			failed: 0,
			mortals: 0,
		});

		// Used, the model survives the lascannon 11 times in 36. Kept, it only dies to a failed save of 2+.
		expect(gain).toBeCloseTo(11 / 36 - 5 / 6);
	});
});

describe("a re-roll of one save", () => {
	const once: Effect = { type: "limitedReroll", value: 1, rolls: ["save"] };
	const REROLL: Resources = { ...NONE, rerollSave: 1 };

	it("is better kept against a weapon that doesn't kill", () => {
		const survival = createSurvival(
			[bolter, lascannon],
			createModel(2, 4, [once]),
			REROLL,
		);
		const getGain = (wounds: number) =>
			survival.getGain(0, "rerollSave", wounds, REROLL, {
				saves: 0,
				failed: 0,
				mortals: 0,
			});

		// Kept, the model survives the lascannon 19 times in 24, with or without the wound that the bolter takes.
		const kept = 1 - (5 / 12) * (1 / 2);
		expect(getGain(2)).toBeCloseTo(7 / 12 - kept);
		expect(getGain(1)).toBeCloseTo((1 / 2) * (7 / 12));
	});

	it("goes together with a die for a save, Damage 0 and other re-rolls", () => {
		const effects: Effect[] = [
			once,
			{ type: "rerollSaves", value: "ones" },
			{ type: "substituteSave", value: 6 },
			{ type: "zeroUnsavedDamage", value: 1 },
		];
		const target = createTarget(
			[{ models: 1, toughness: 6, wounds: 6, save: 3 }],
			{ effects },
		);
		const weapons: WeaponOptions[] = [
			{ id: "bolt rifle", attacks: "8", ap: 1 },
			{ id: "plasma", attacks: "D3", strength: 8, ap: 3, damage: "2" },
			{ ...lascannon, keywords: [], strength: 12, ap: 3, count: 3 },
		];
		const limits: Resources = { ...REROLL, save: 1, zeroUnsavedDamage: 1 };
		const { destroyed } = simulate({
			attack: { weapons: weapons.map(createWeapon), situation: SITUATION },
			target,
		});

		expect(
			Math.abs(
				createSurvival(weapons, target, limits).getChance(6, limits) -
					(1 - destroyed),
			),
		).toBeLessThan(0.015);
	});
});

describe("a save that's changed to a 6", () => {
	const once: Effect = { type: "changeToSix", value: 1, rolls: ["save"] };
	const SIX: Resources = { ...NONE, sixSave: 1 };
	const none = { saves: 0, failed: 0, mortals: 0 };

	it("is used or kept like Damage 0 for a failed save", () => {
		const survival = createSurvival(
			[{ ...bolter, attacks: "3" }, lascannon],
			createModel(3, 4, [once]),
			SIX,
		);
		const getGain = (wounds: number) =>
			survival.getGain(0, "sixSave", wounds, SIX, none);

		expect(getGain(1)).toBeCloseTo(1 - (5 / 6) * (1 / 2));
		expect(getGain(3)).toBeCloseTo(-(5 / 12) * (5 / 6));
	});

	it("isn't kept for a weapon that nothing saves an attack from", () => {
		// With an AP of 3, the lascannon would need a save of 7+.
		const survival = createSurvival(
			[bolter, { ...lascannon, ap: 3 }],
			createModel(3, 4, [once]),
			SIX,
		);

		// It always kills a model with 2 wounds left, and one with 3 unless it rolls a 1 for the damage.
		expect(survival.getGain(0, "sixSave", 3, SIX, none)).toBeCloseTo(
			(5 / 6) * (1 - 5 / 6),
		);
	});
});

describe("the chance to survive", () => {
	it.each<[Effect[], Resources]>([
		[[{ type: "zeroUnsavedDamage", value: 1 }], ONCE],
		[[{ type: "zeroDamage", value: 1 }], { ...NONE, zeroDamage: 1 }],
		[
			[
				{ type: "damage", value: -1 },
				{ type: "zeroDamage", value: 2 },
				{ type: "zeroUnsavedDamage", value: 1 },
			],
			{ ...ONCE, zeroDamage: 2 },
		],
		[
			[{ type: "changeToSix", value: 1, rolls: ["save"] }],
			{ ...NONE, sixSave: 1 },
		],
	])("is the one that playing out the fight gives (%j)", (effects, limits) => {
		const target = createTarget(
			[{ models: 1, toughness: 6, wounds: 8, save: 3 }],
			{ effects: [{ type: "feelNoPain", value: 6 }, ...effects] },
		);
		const weapons: WeaponOptions[] = [
			{
				id: "bolt rifle",
				count: 10,
				attacks: "2",
				ap: 1,
				keywords: ["SUSTAINED HITS 1"],
			},
			{
				id: "heavy gun",
				count: 2,
				attacks: "D3",
				skill: 4,
				strength: 8,
				ap: 2,
				damage: "D3",
				keywords: ["LETHAL HITS"],
			},
			{
				id: "plasma",
				strength: 7,
				attacks: "2",
				damage: "2",
				keywords: ["DEVASTATING WOUNDS", "ANTI-INFANTRY 2+"],
			},
			{ ...lascannon, keywords: [], skill: 3, strength: 12, ap: 3 },
		];
		const survival = createSurvival(weapons, target, limits);
		const { destroyed } = simulate({
			attack: { weapons: weapons.map(createWeapon), situation: SITUATION },
			target,
		});

		expect(
			Math.abs(survival.getChance(8, limits) - (1 - destroyed)),
		).toBeLessThan(0.015);
	});

	it("allows for the better AP of critical wounds", () => {
		const target = createModel(3, 3, []);
		const claws: WeaponOptions = {
			...sure,
			attacks: "6",
			strength: 4,
			effects: [{ type: "ap", value: 3, when: { criticalWound: true } }],
		};

		// Each attack gets through with a wound roll of 4 or 5 and a save of 1 or 2, or with a 6 and a save below 6.
		const unsaved = (2 / 6) * (2 / 6) + (1 / 6) * (5 / 6);
		const getChance = (count: number, ways: number) =>
			ways * unsaved ** count * (1 - unsaved) ** (6 - count);
		expect(
			createSurvival([claws], target, NONE).getChance(3, NONE),
		).toBeCloseTo(getChance(0, 1) + getChance(1, 6) + getChance(2, 15));
	});
});
