import type { Effect } from "@/simulation/effects";
import { describe, expect, it } from "@jest/globals";
import type { BattleUnit } from "../types";
import {
	attachUnit,
	createCustomUnit,
	createWeapon as createCustomWeapon,
	createModel,
	createUnit,
	detachUnit,
	fitModels,
	getMaxWeaponCount,
	getModifiers,
	getWeaponCount,
	getWeaponModifiers,
	getWeaponName,
	groupByPart,
	reorderItems,
	replaceItem,
	setModelCount,
	setWeaponCount,
	toggleModifier,
	toggleWeaponModifier,
} from "../unit";
import { createLeader, createSquad, createWeapon, getWeapon } from "./fixtures";

function count(unit: BattleUnit, name: string, type?: string): number {
	return getWeaponCount(unit, getWeapon(unit, name, type));
}

describe("weapons", () => {
	const squad = createUnit(
		createSquad({
			weapons: [
				createWeapon(),
				createWeapon({ name: "Plasma gun", used: [0], replaces: ["Rifle"] }),
			],
		}),
	);
	const withPlasma = setWeaponCount(squad, getWeapon(squad, "Plasma gun"), 2);

	it("depend on the number of models", () => {
		const models = squad.models.map((model) => ({ ...model, count: 10 }));

		expect(count(squad, "Rifle")).toBe(5);
		expect(count({ ...squad, models }, "Rifle")).toBe(10);
	});

	it("are given up for other weapons", () => {
		expect(count(withPlasma, "Plasma gun")).toBe(2);
		expect(count(withPlasma, "Rifle")).toBe(3);
	});

	it("come back when the other weapon is removed", () => {
		const plasma = getWeapon(withPlasma, "Plasma gun");

		expect(count(setWeaponCount(withPlasma, plasma, 0), "Rifle")).toBe(5);
	});

	it("can be removed without getting another weapon", () => {
		const fewer = setWeaponCount(squad, getWeapon(squad, "Rifle"), 3);

		expect(count(fewer, "Rifle")).toBe(3);
		expect(count(fewer, "Plasma gun")).toBe(0);
	});

	describe("that can replace each other", () => {
		// Like battlesuits, whose models each have a missile pod and a plasma rifle, and can swap either.
		const suits = createUnit(
			createSquad({
				weapons: [
					createWeapon({ name: "Missile pod", replaces: ["Plasma rifle"] }),
					createWeapon({ name: "Plasma rifle", replaces: ["Missile pod"] }),
				],
			}),
		);
		const set = (unit: BattleUnit, name: string, value: number) =>
			setWeaponCount(unit, getWeapon(unit, name), value);
		const counts = (unit: BattleUnit) => [
			count(unit, "Missile pod"),
			count(unit, "Plasma rifle"),
		];
		const noPlasma = set(suits, "Plasma rifle", 0);

		it("fill free hands before others are given up", () => {
			expect(counts(noPlasma)).toEqual([5, 0]);
			expect(counts(set(noPlasma, "Plasma rifle", 1))).toEqual([5, 1]);
			expect(counts(set(noPlasma, "Plasma rifle", 5))).toEqual([5, 5]);
			expect(counts(set(noPlasma, "Plasma rifle", 7))).toEqual([3, 7]);
		});

		it("are given up for each other when every hand is full", () => {
			const missiles = set(suits, "Missile pod", 10);

			expect(counts(missiles)).toEqual([10, 0]);
			expect(counts(set(missiles, "Missile pod", 6))).toEqual([6, 4]);
		});

		it("don't come back if they weren't given up", () => {
			const more = set(noPlasma, "Missile pod", 6);

			expect(counts(more)).toEqual([6, 0]);
			expect(counts(set(more, "Missile pod", 5))).toEqual([5, 0]);
		});

		it("never become more than the models can hold", () => {
			const plasma = getWeapon(suits, "Plasma rifle");
			const tooMany = set(suits, "Plasma rifle", 15);

			expect(getMaxWeaponCount(suits, plasma)).toBe(10);
			expect(counts(tooMany)).toEqual([0, 10]);
			expect(counts(set(tooMany, "Plasma rifle", 9))).toEqual([1, 9]);
		});

		it("are left out if they were added and some models are gone", () => {
			const plasma = set(suits, "Plasma rifle", 10);
			const [model] = plasma.models;
			if (!model) throw new Error("The unit has no models.");
			const fewer = setModelCount(plasma, model, 3);

			expect(counts(fewer)).toEqual([0, 6]);
			expect(counts(setModelCount(fewer, model, 5))).toEqual([0, 10]);
		});

		it("are kept within the limit if too many were saved before", () => {
			const [missiles, plasma] = suits.weapons;
			if (!missiles || !plasma) throw new Error("The unit has no weapons.");
			const weapons = replaceItem(
				replaceItem(suits.weapons, { ...missiles, extra: -5 }),
				{ ...plasma, extra: 10 },
			);
			const saved = { ...suits, weapons };

			expect(counts(saved)).toEqual([0, 10]);
			expect(counts(set(saved, "Plasma rifle", 9))).toEqual([1, 9]);
		});
	});

	it("that nobody uses at first fit once in each model's hands", () => {
		const squad = createUnit(
			createSquad({ weapons: [createWeapon({ name: "Pistol", used: [0] })] }),
		);
		const pistol = getWeapon(squad, "Pistol");

		expect(getMaxWeaponCount(squad, pistol)).toBe(5);
		expect(count(setWeaponCount(squad, pistol, 8), "Pistol")).toBe(5);
	});

	it("are swapped for both shooting and fighting", () => {
		const swap = { used: [0], replaces: ["Axe"] };
		const guard = createUnit(
			createSquad({
				weapons: [
					createWeapon({ name: "Axe" }),
					createWeapon({ name: "Spear", ...swap }),
					createWeapon({ name: "Axe", type: "melee" }),
					createWeapon({ name: "Spear", type: "melee", ...swap }),
				],
			}),
		);
		const changed = setWeaponCount(guard, getWeapon(guard, "Spear"), 1);

		expect(count(changed, "Spear", "melee")).toBe(1);
		expect(count(changed, "Axe", "melee")).toBe(4);
	});
});

describe("modifiers", () => {
	const squad = createUnit(createSquad());
	const lethal: Effect = { type: "keyword", value: "LETHAL HITS" };
	const plusOne: Effect = { type: "hitRoll", value: 1 };

	it("can be added to every weapon and removed again", () => {
		const one = toggleModifier(squad, "attack", lethal);
		const both = toggleModifier(one, "attack", plusOne);

		expect(getModifiers(both, "attack")).toEqual([lethal, plusOne]);
		expect(getModifiers(both, "defence")).toEqual([]);
		expect(
			getModifiers(toggleModifier(both, "attack", lethal), "attack"),
		).toEqual([plusOne]);
	});

	it("can change a single weapon, including its own abilities", () => {
		const [profile] = createWeapon().profiles;
		if (!profile) throw new Error("The weapon needs a profile.");

		const profiles = [{ ...profile, keywords: ["LETHAL HITS"] }];
		const weapon = getWeapon(
			createUnit(createSquad({ weapons: [createWeapon({ profiles })] })),
			"Rifle",
		);
		const changed = toggleWeaponModifier(
			toggleWeaponModifier(weapon, lethal),
			plusOne,
		);

		expect(getWeaponModifiers(weapon)).toEqual([lethal]);
		expect(getWeaponModifiers(changed)).toEqual([plusOne]);
	});

	it("leaves out abilities that don't change the result", () => {
		const [profile] = createWeapon().profiles;
		if (!profile) throw new Error("The weapon needs a profile.");

		const keywords = ["ASSAULT", "LETHAL HITS", "ONE SHOT", "C'TAN POWER"];
		const weapon = getWeapon(
			createUnit(
				createSquad({
					weapons: [createWeapon({ profiles: [{ ...profile, keywords }] })],
				}),
			),
			"Rifle",
		);

		expect(getWeaponModifiers(weapon)).toEqual([lethal]);
		// They're still there, so a weapon with Extra Attacks is still used.
		const changed = toggleWeaponModifier(weapon, lethal);
		expect(changed.profiles[0]?.keywords).toEqual([
			"ASSAULT",
			"ONE SHOT",
			"C'TAN POWER",
		]);
	});
});

describe("attached characters", () => {
	const leader = createLeader();

	it("join the unit after its other models", () => {
		const unit = attachUnit(createUnit(createSquad()), leader);

		expect(unit.parts.map(({ name }) => name)).toEqual(["Squad", "Leader"]);
		expect(unit.models.map(({ name }) => name)).toEqual(["Trooper", "Leader"]);
		expect(count(unit, "Relic blade")).toBe(1);
	});

	it("are named when they have the same weapons as the unit", () => {
		const weapons = [createWeapon(), createWeapon({ name: "Pistol" })];
		const unit = attachUnit(
			createUnit(createSquad()),
			createLeader({ weapons }),
		);

		expect(unit.weapons.map((weapon) => getWeaponName(unit, weapon))).toEqual([
			"Rifle (Squad)",
			"Knife",
			"Rifle (Leader)",
			"Pistol",
		]);
	});

	it("are only named when the other weapon is used", () => {
		const spare = createWeapon({ used: [0] });
		const unit = attachUnit(
			createUnit(createSquad()),
			createLeader({ weapons: [spare] }),
		);

		expect(getWeaponName(unit, getWeapon(unit, "Rifle"))).toBe("Rifle");
	});

	it("keep their weapons apart, even weapons added later", () => {
		const unit = attachUnit(createUnit(createSquad()), leader);
		const custom = createCustomWeapon(unit, "melee", leader.id);
		const groups = groupByPart(unit.parts, [...unit.weapons, custom]);

		expect(
			groups.map(({ part, items }) => [
				part.name,
				items.map(({ name }) => name),
			]),
		).toEqual([
			["Squad", ["Rifle", "Knife"]],
			["Leader", ["Relic blade", "Custom weapon"]],
		]);
	});

	it("can leave again", () => {
		const squad = createUnit(createSquad());

		expect(detachUnit(attachUnit(squad, leader), leader.id)).toEqual(squad);
	});
});

describe("models", () => {
	const squad = createUnit(createSquad());
	const [trooper] = squad.models;
	if (!trooper) throw new Error("The squad has no models.");

	it("never become more than the datasheet allows", () => {
		const [more] = setModelCount(squad, trooper, 15).models;

		expect(more?.count).toBe(10);
	});

	it("are brought within the limit if too many were saved before", () => {
		const saved = { ...squad, models: [{ ...trooper, count: 15 }] };

		expect(fitModels(saved).models[0]?.count).toBe(10);
		expect(fitModels(squad)).toBe(squad);
	});
});

describe("custom models and weapons", () => {
	it("get names that charts can tell apart", () => {
		const unit = createCustomUnit("Test");
		const weapon = createCustomWeapon(unit, "ranged");
		const withTwo = { ...unit, weapons: [...unit.weapons, weapon] };

		expect(weapon.name).toBe("Custom weapon 2");
		expect(createCustomWeapon(withTwo, "ranged").name).toBe("Custom weapon 3");
		// Melee weapons are counted on their own.
		expect(createCustomWeapon(withTwo, "melee").name).toBe("Custom weapon 2");
		expect(createModel(unit).name).toBe("Custom model 2");
	});

	it("can have any number of models", () => {
		const unit = createCustomUnit("Test");
		const [model] = unit.models;
		if (!model) throw new Error("The unit has no models.");

		expect(setModelCount(unit, model, 50).models[0]?.count).toBe(50);
	});

	it("can have any number of weapons", () => {
		const unit = createCustomUnit("Test");
		const weapon = getWeapon(unit, "Custom weapon", "ranged");

		expect(count(setWeaponCount(unit, weapon, 50), weapon.name)).toBe(50);
	});
});

describe("sorting some items", () => {
	it("keeps them in the places of the others", () => {
		expect(reorderItems(["a", "x", "b", "y", "c"], ["c", "a", "b"])).toEqual([
			"c",
			"x",
			"a",
			"y",
			"b",
		]);
	});
});
