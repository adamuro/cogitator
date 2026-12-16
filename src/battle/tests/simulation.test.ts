import { describe, expect, it } from "@jest/globals";
import type { Ability, Weapon } from "@/catalogue/types";
import type { Effect } from "@/simulation/effects";
import type { Situation } from "@/simulation/types";
import { NO_DETACHMENTS } from "../detachments";
import {
	getAttackingWeapons,
	getAttackType,
	getFight,
	getHazardDamage,
	getRelevantSituation,
	getTarget,
	NO_SITUATION,
} from "../simulation";
import { NO_STRATAGEMS } from "../stratagems";
import type { BattleUnit } from "../types";
import {
	attachUnit,
	createWeapon as createCustomWeapon,
	createUnit,
	toggleModifier,
} from "../unit";
import { createLeader, createSquad, createWeapon } from "./fixtures";

const plusOne: Effect = { type: "hitRoll", value: 1 };

function createAbility(ability: Partial<Ability>): Ability {
	return { name: "Ability", side: "attack", effects: [plusOne], ...ability };
}

/** Returns the names of the weapons that are affected by an ability of the leader. */
function getAffectedWeapons(ability: Partial<Ability>, isAttached = true) {
	const leader = createLeader({ abilities: [createAbility(ability)] });
	const unit = isAttached
		? attachUnit(createUnit(createSquad()), leader)
		: createUnit(leader);

	return getAttackingWeapons(unit, "melee")
		.filter(({ effects }) => effects.length > 0)
		.map(({ id }) => unit.weapons.find((weapon) => weapon.id === id)?.name);
}

describe("attack type", () => {
	const axe = createWeapon({ name: "Axe", type: "melee", used: [2] });
	const rifle = createWeapon();

	it("is the one that the unit is better at", () => {
		const getType = (...weapons: Weapon[]) =>
			getAttackType(createUnit(createSquad({ weapons })));

		expect(getType(rifle)).toBe("ranged");
		expect(getType(rifle, { ...axe, used: [1] })).toBe("ranged");
		expect(getType(rifle, axe)).toBe("melee");
	});

	it("stays the same if the unit has weapons for it", () => {
		const unit = createUnit(createSquad({ weapons: [rifle, axe] }));

		expect(getAttackType(unit, "ranged")).toBe("ranged");
		expect(
			getAttackType(createUnit(createSquad({ weapons: [rifle] })), "melee"),
		).toBe("ranged");
	});
});

describe("attacking weapons", () => {
	it("attack in the order of the parts of the unit", () => {
		const unit = attachUnit(createUnit(createSquad()), createLeader());
		const custom = createCustomWeapon(unit, "melee");
		const weapons = [...unit.weapons, custom];

		expect(
			getAttackingWeapons({ ...unit, weapons }, "melee").map(
				({ id }) => weapons.find((weapon) => weapon.id === id)?.name,
			),
		).toEqual(["Knife", "Custom weapon", "Relic blade"]);
	});
});

describe("abilities that help attacks", () => {
	it("affect the whole attached unit", () => {
		expect(getAffectedWeapons({})).toEqual(["Knife", "Relic blade"]);
	});

	it("only affect the model that has them if they say so", () => {
		expect(getAffectedWeapons({ single: true })).toEqual(["Relic blade"]);
	});

	it("only affect the weapon that they mention", () => {
		expect(getAffectedWeapons({ weapon: "Knife" })).toEqual(["Knife"]);
	});

	it("only work while leading a unit if they say so", () => {
		expect(getAffectedWeapons({ leading: true })).toHaveLength(2);
		expect(getAffectedWeapons({ leading: true }, false)).toEqual([]);
	});

	it("have to be switched on if they're optional", () => {
		expect(getAffectedWeapons({ optional: true })).toEqual([]);
	});
});

describe("target", () => {
	const minusOne: Effect = { type: "hitRoll", value: -1 };
	const leader = createLeader({
		abilities: [
			createAbility({ side: "defence", effects: [minusOne], single: true }),
		],
	});

	it("keeps the saves and abilities of a leader to the leader", () => {
		const target = getTarget(attachUnit(createUnit(createSquad()), leader));

		expect(target.effects).toEqual([]);
		expect(target.groups).toMatchObject([
			{ models: 5, attached: false, character: false, effects: [] },
			{
				models: 1,
				attached: true,
				character: true,
				effects: [{ type: "invulnerable", value: 4 }, minusOne],
			},
		]);
	});

	it("is fully affected by its own abilities when it's alone", () => {
		expect(getTarget(createUnit(leader)).effects).toEqual([minusOne]);
	});

	it("keeps what's for the attached characters to them", () => {
		const bodyguard = createAbility({
			side: "defence",
			effects: [{ type: "feelNoPain", value: 5 }],
			characters: true,
		});
		const guards = createUnit(createSquad({ abilities: [bodyguard] }));
		const getEffects = (unit: typeof guards) => {
			const { effects, groups } = getTarget(unit);
			return [effects, ...groups.map((group) => group.effects)];
		};

		expect(getEffects(guards)).toEqual([[], []]);
		expect(getEffects(attachUnit(guards, createLeader()))).toEqual([
			[],
			[],
			[
				{ type: "invulnerable", value: 4 },
				{ type: "feelNoPain", value: 5 },
			],
		]);
	});

	it("has the keywords of every datasheet", () => {
		const target = getTarget(attachUnit(createUnit(createSquad()), leader));

		expect(target.keywords).toEqual(["INFANTRY", "CHARACTER"]);
	});
});

describe("weapons with special rules", () => {
	const hazardous: Effect = { type: "keyword", value: "HAZARDOUS" };

	function getWeapons(keywords: string[], keywordsOfUnit = ["INFANTRY"]) {
		const [profile] = createWeapon().profiles;
		if (!profile) throw new Error("The weapon needs a profile.");

		const weapons = [createWeapon({ profiles: [{ ...profile, keywords }] })];
		const unit = createUnit(createSquad({ weapons, keywords: keywordsOfUnit }));
		return { unit, weapons: getAttackingWeapons(unit, "ranged") };
	}

	it("decide which facts about the fight matter", () => {
		const getFacts = (keywords: string[], situation: Partial<Situation> = {}) =>
			getRelevantSituation(
				getWeapons(keywords).weapons,
				{ ...NO_SITUATION, ...situation },
				[],
			).filter((fact) => ["halfRange", "steady", "stationary"].includes(fact));

		expect(getFacts(["RAPID FIRE 1"])).toEqual(["halfRange"]);
		// Heavy weapons only need a unit that barely moved, and Indirect Fire one that didn't move at all.
		expect(getFacts(["HEAVY"])).toEqual(["steady"]);
		expect(getFacts(["HEAVY", "INDIRECT FIRE"])).toEqual(["steady"]);
		expect(getFacts(["HEAVY", "INDIRECT FIRE"], { indirect: true })).toEqual([
			"steady",
			"stationary",
		]);
	});

	it("can have rules for a unit that didn't move at all", () => {
		const { weapons } = getWeapons([]);
		const effect: Effect = {
			type: "attacks",
			value: 1,
			when: { situation: "stationary" },
		};

		expect(
			getRelevantSituation(
				weapons.map((weapon) => ({ ...weapon, effects: [effect] })),
				NO_SITUATION,
				[],
			),
		).toContain("stationary");
	});

	it("get nothing from Plunging Fire in a fight with an Aircraft", () => {
		const { unit: squad, weapons } = getWeapons([]);
		const aircraft = createUnit(createSquad({ keywords: ["AIRCRAFT"] }));
		const situation = { ...NO_SITUATION, plungingFire: true };
		const isRelevant = (defender: BattleUnit) =>
			getRelevantSituation(weapons, situation, [squad, defender]).includes(
				"plungingFire",
			);
		const isUsed = (attacker: BattleUnit, defender: BattleUnit) =>
			getFight({
				attacker,
				defender,
				attackType: "ranged",
				situation,
				stratagems: NO_STRATAGEMS,
				detachments: NO_DETACHMENTS,
			})?.attack.situation.plungingFire;

		expect([isRelevant(squad), isUsed(squad, squad)]).toEqual([true, true]);
		expect(isRelevant(aircraft)).toBe(false);
		expect(isUsed(squad, aircraft)).toBe(false);
		expect(isUsed(aircraft, squad)).toBe(false);
	});

	it("can hurt their own unit", () => {
		const squad = getWeapons(["HAZARDOUS"]);
		const tanks = getWeapons(["HAZARDOUS"], ["VEHICLE"]);

		expect(getHazardDamage(squad.unit, squad.weapons)).toBeCloseTo(5 / 3);
		expect(getHazardDamage(tanks.unit, tanks.weapons)).toBeCloseTo(5);
	});

	it("can get them from a modifier of the whole unit", () => {
		const unit = toggleModifier(getWeapons([]).unit, "attack", hazardous);

		expect(
			getHazardDamage(unit, getAttackingWeapons(unit, "ranged")),
		).toBeCloseTo(5 / 3);
	});

	it("hurt their own unit less if a rule helps its hazard rolls", () => {
		const getDamage = (...effects: Effect[]) => {
			const { unit, weapons } = getWeapons(["HAZARDOUS"]);
			const helped = weapons.map((weapon) => ({ ...weapon, effects }));
			return getHazardDamage(unit, helped);
		};
		const plusOne: Effect = { type: "hazardRoll", value: 1 };

		expect(getDamage(plusOne)).toBeCloseTo(5 / 6);
		expect(getDamage({ type: "rerollHazards" })).toBeCloseTo(5 / 9);
		expect(getDamage(plusOne, { type: "rerollHazards" })).toBeCloseTo(5 / 36);
		// Rules for other attacks don't help.
		expect(getDamage({ ...plusOne, when: { attack: "melee" } })).toBeCloseTo(
			5 / 3,
		);
	});

	it("can get them from the rules of their target", () => {
		const { unit } = getWeapons([]);
		const curse = createAbility({ side: "defence", effects: [hazardous] });
		const fight = getFight({
			attacker: unit,
			defender: createUnit(createSquad({ abilities: [curse] })),
			attackType: "ranged",
			situation: NO_SITUATION,
			stratagems: NO_STRATAGEMS,
			detachments: NO_DETACHMENTS,
		});

		expect(getHazardDamage(unit, fight?.attack.weapons ?? [])).toBeCloseTo(
			5 / 3,
		);
	});
});
