import { describe, expect, it } from "@jest/globals";
import type { Ability, Weapon } from "@/catalogue/types";
import type { Effect } from "@/simulation/effects";
import {
	getAttackingWeapons,
	getAttackType,
	getHazardDamage,
	getRelevantSituation,
	getTarget,
	NO_SITUATION,
} from "../simulation";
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

	it("has the keywords of every datasheet", () => {
		const target = getTarget(attachUnit(createUnit(createSquad()), leader));

		expect(target.keywords).toEqual(["INFANTRY", "CHARACTER"]);
	});
});

describe("weapons with special rules", () => {
	function getWeapons(keywords: string[], keywordsOfUnit = ["INFANTRY"]) {
		const [profile] = createWeapon().profiles;
		if (!profile) throw new Error("The weapon needs a profile.");

		const weapons = [createWeapon({ profiles: [{ ...profile, keywords }] })];
		const unit = createUnit(createSquad({ weapons, keywords: keywordsOfUnit }));
		return { unit, weapons: getAttackingWeapons(unit, "ranged") };
	}

	it("decide which facts about the fight matter", () => {
		const { weapons } = getWeapons(["RAPID FIRE 1"]);

		expect(getRelevantSituation(weapons, NO_SITUATION)).toContain("halfRange");
		expect(getRelevantSituation(weapons, NO_SITUATION)).not.toContain(
			"stationary",
		);
	});

	it("can hurt their own unit", () => {
		const squad = getWeapons(["HAZARDOUS"]);
		const tanks = getWeapons(["HAZARDOUS"], ["VEHICLE"]);

		expect(getHazardDamage(squad.unit, squad.weapons)).toBeCloseTo(5 / 3);
		expect(getHazardDamage(tanks.unit, tanks.weapons)).toBeCloseTo(5);
	});

	it("can get them from a modifier of the whole unit", () => {
		const hazardous: Effect = { type: "keyword", value: "HAZARDOUS" };
		const unit = toggleModifier(getWeapons([]).unit, "attack", hazardous);

		expect(
			getHazardDamage(unit, getAttackingWeapons(unit, "ranged")),
		).toBeCloseTo(5 / 3);
	});
});
