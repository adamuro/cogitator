import type { Ability, Unit } from "@/catalogue/types";
import { describe, expect, it } from "@jest/globals";
import { refreshUnit } from "../refresh";
import type { BattleUnit } from "../types";
import {
	attachUnit,
	createCustomUnit,
	createWeapon as createCustomWeapon,
	createUnit,
	getWeaponCount,
	replaceItem,
	setModelCount,
	setWeaponCount,
	toggleModifier,
} from "../unit";
import { createLeader, createSquad, createWeapon, getWeapon } from "./fixtures";

const getDatasheets = (...units: Unit[]) =>
	new Map(units.map((unit) => [unit.id, unit]));

const ABILITY: Ability = {
	name: "Steady aim",
	side: "attack",
	effects: [{ type: "hitRoll", value: 1 }],
	optional: true,
};

// A squad saved before its datasheet limited the plasma gun to 1 for every 5 models.
const PLASMA = { name: "Plasma gun", used: [0], replaces: ["Rifle"] };
const before = createSquad({
	weapons: [createWeapon(), createWeapon(PLASMA)],
	abilities: [ABILITY],
});
const [trooper] = before.models;
if (!trooper) throw new Error("The squad has no models.");
const after = createSquad({
	points: [
		{ models: 5, cost: 90 },
		{ models: 10, cost: 170 },
	],
	keywords: ["INFANTRY", "IMPERIUM"],
	models: [{ ...trooper, maxCount: 8 }],
	weapons: [
		createWeapon(),
		createWeapon({ ...PLASMA, limit: { offered: [{ count: 1, per: 5 }] } }),
	],
	abilities: [{ ...ABILITY, effects: [{ type: "hitRoll", value: 2 }] }],
});

/** The squad as the player left it: more plasma guns, a stronger rifle, a tougher model and so on. */
function changeSquad(unit: BattleUnit): BattleUnit {
	const [model] = unit.models;
	const [ability] = unit.abilities;
	if (!model || !ability) throw new Error("The squad is missing something.");
	const plasma = setWeaponCount(unit, getWeapon(unit, "Plasma gun"), 3);
	const rifle = getWeapon(plasma, "Rifle");
	const profiles = rifle.profiles.map((profile) => ({
		...profile,
		strength: 6,
	}));
	const changed = {
		...plasma,
		models: replaceItem(plasma.models, { ...model, toughness: 5 }),
		weapons: replaceItem(plasma.weapons, { ...rifle, profiles }),
		abilities: replaceItem(plasma.abilities, { ...ability, active: true }),
	};
	const withCustom = {
		...changed,
		weapons: [...changed.weapons, createCustomWeapon(changed, "ranged")],
	};
	return toggleModifier(withCustom, "attack", { type: "woundRoll", value: 1 });
}

describe("saved units", () => {
	const saved = changeSquad(createUnit(before));
	const refreshed = refreshUnit(saved, getDatasheets(after));

	it("take the latest rules from their datasheets", () => {
		expect(refreshed.parts[0]).toMatchObject({
			points: after.points,
			keywords: after.keywords,
		});
		expect(refreshed.models[0]?.maxCount).toBe(8);
		expect(getWeapon(refreshed, "Plasma gun").limit).toEqual({
			offered: [{ count: 1, per: 5 }],
		});
		expect(refreshed.abilities[0]?.effects).toEqual([
			{ type: "hitRoll", value: 2 },
		]);
	});

	it("keep everything that the player changed", () => {
		const [model] = refreshed.models;
		const [ability] = refreshed.abilities;

		expect(model?.toughness).toBe(5);
		expect(ability?.active).toBe(true);
		expect(getWeapon(refreshed, "Rifle").profiles[0]?.strength).toBe(6);
		expect(refreshed.weapons.map(({ name, extra }) => [name, extra])).toEqual(
			saved.weapons.map(({ name, extra }) => [name, extra]),
		);
		expect(refreshed.abilities.filter(({ custom }) => custom)).toEqual(
			saved.abilities.filter(({ custom }) => custom),
		);
	});

	it("are held to the new limits", () => {
		const plasma = getWeapon(refreshed, "Plasma gun");

		expect(getWeaponCount(saved, getWeapon(saved, "Plasma gun"))).toBe(3);
		expect(getWeaponCount(refreshed, plasma)).toBe(1);
	});

	it("stay the same if their datasheets haven't changed", () => {
		expect(refreshUnit(saved, getDatasheets(before))).toBe(saved);
		expect(refreshUnit(refreshed, getDatasheets(after))).toBe(refreshed);
		expect(refreshUnit(saved, new Map())).toBe(saved);
	});

	it("keep their weapons if their datasheets have other weapons now", () => {
		const renamed = {
			...after,
			weapons: after.weapons.map((weapon) => ({ ...weapon, name: "Lasgun" })),
		};
		const kept = refreshUnit(saved, getDatasheets(renamed));

		expect(kept.weapons).toBe(saved.weapons);
		expect(kept.models[0]?.maxCount).toBe(8);
		expect(kept.parts[0]?.points).toEqual(after.points);
	});

	it("keep their models and weapons if their datasheets have other models now", () => {
		const sergeant = { ...trooper, name: "Sergeant", count: 1, maxCount: 1 };
		const withSergeant = { ...after, models: [sergeant, ...after.models] };
		const kept = refreshUnit(saved, getDatasheets(withSergeant));

		expect(kept.models).toBe(saved.models);
		expect(kept.weapons).toBe(saved.weapons);
	});

	it("refresh the characters attached to them", () => {
		const leader = createLeader();
		const unit = attachUnit(createUnit(before), leader);
		const limited = {
			...leader,
			weapons: leader.weapons.map((weapon) => ({
				...weapon,
				limit: { offered: [] },
			})),
		};
		const updated = refreshUnit(unit, getDatasheets(after, limited));

		expect(getWeapon(updated, "Relic blade").limit).toEqual({ offered: [] });
		expect(getWeapon(updated, "Plasma gun").limit).toBeDefined();
	});

	it("leave units without datasheets alone", () => {
		const custom = createCustomUnit("Test");
		const [model] = custom.models;
		if (!model) throw new Error("The unit has no models.");
		const bigger = setModelCount(custom, model, 3);

		expect(refreshUnit(bigger, getDatasheets(after))).toBe(bigger);
	});
});
