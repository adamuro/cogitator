import { describe, expect, it } from "@jest/globals";
import type { Unit, Wargear } from "@/catalogue/types";
import type { Effect } from "@/simulation/effects";
import { simulate } from "@/simulation/simulate";
import { NO_DETACHMENTS } from "../detachments";
import { getPointsLost } from "../points";
import { refreshUnit } from "../refresh";
import { describeFight, rebuildFight } from "../share";
import {
	getAttackingWeapons,
	getFight,
	getModelGroups,
	getTarget,
	NO_SITUATION,
} from "../simulation";
import { NO_STRATAGEMS } from "../stratagems";
import type { Battle, BattleUnit, BattleWargear } from "../types";
import {
	attachUnit,
	createModel,
	createUnit,
	detachUnit,
	getMaxWeaponCount,
	getWeaponCount,
	setModelCount,
	setWargearCount,
	setWeaponCount,
	sortModels,
} from "../unit";
import {
	getMaxWargearCount,
	getWargearChoices,
	getWargearCount,
	getWargearName,
} from "../wargear";
import { createLeader, createSquad, createWeapon, getWeapon } from "./fixtures";

const GUN_DRONE: Wargear = {
	name: "Gun drone",
	abilities: [],
	limit: { option: 0, takers: { count: 1, per: 1 }, each: 2, room: 2 },
};
const SHIELD_DRONE: Wargear = {
	name: "Shield drone",
	abilities: [
		{
			name: "Shield drone",
			side: "defence",
			single: true,
			effects: [{ type: "wounds", value: 1 }],
		},
	],
	limit: { option: 0, takers: { count: 1, per: 1 }, each: 2, room: 2 },
};
// Only the first model of the datasheet, the Shas'vre, can take it.
const GUARDIAN_DRONE: Wargear = {
	name: "Guardian drone",
	abilities: [
		{
			name: "Guardian drone",
			side: "defence",
			effects: [{ type: "woundRoll", value: -1, when: { attack: "ranged" } }],
		},
	],
	limit: { option: 1, takers: { count: 1, model: 0 }, each: 1, room: 1 },
};

/** Three battlesuits, which can each take two drones. */
const team = createSquad({
	id: "team",
	name: "Battlesuits",
	models: [
		{
			name: "Shas'vre",
			count: 1,
			maxCount: 1,
			toughness: 5,
			wounds: 4,
			save: 3,
		},
		{
			name: "Shas'ui",
			count: 2,
			maxCount: 5,
			toughness: 5,
			wounds: 4,
			save: 3,
		},
	],
	weapons: [
		createWeapon({ name: "Burst cannon", used: [1, 1] }),
		createWeapon({
			name: "Gun drone",
			profiles: [
				{
					attacks: "2",
					skill: 5,
					strength: 5,
					ap: 0,
					damage: "1",
					keywords: ["TWIN-LINKED"],
				},
			],
			used: [0, 0],
			wargear: "Gun drone",
		}),
	],
	wargear: [GUN_DRONE, SHIELD_DRONE, GUARDIAN_DRONE],
});

const SHIELD_GENERATOR: Wargear = {
	name: "Shield generator",
	abilities: [
		{
			name: "Shield generator",
			side: "defence",
			single: true,
			effects: [{ type: "invulnerable", value: 4 }],
		},
	],
	limit: { option: 2, takers: { count: 1, per: 1 }, each: 1, room: 3 },
};
const WEAPON_SUPPORT: Wargear = {
	name: "Weapon support system",
	abilities: [
		{
			name: "Weapon support system",
			side: "attack",
			single: true,
			effects: [{ type: "ignoreHitModifiers", when: { attack: "ranged" } }],
		},
	],
	limit: { option: 2, takers: { count: 1, per: 1 }, each: 1, room: 3 },
};

/** The battlesuits with wargear that only changes the models that carry it. */
const suits = createSquad({
	...team,
	id: "suits",
	weapons: [
		createWeapon({ name: "Burst cannon", used: [1, 1] }),
		// Only the Shas'vre can take one.
		createWeapon({
			name: "Plasma rifle",
			used: [0, 0],
			replaces: ["Burst cannon"],
			limit: { offered: [{ count: 1, model: 0 }] },
		}),
		createWeapon({
			name: "Fusion blaster",
			used: [0, 0],
			replaces: ["Burst cannon"],
		}),
		createWeapon({ name: "Battlesuit fists", type: "melee", used: [1, 1] }),
	],
	wargear: [SHIELD_GENERATOR, WEAPON_SUPPORT],
});

// Every model has a slabshield, which it can swap for a brute shield.
const SLABSHIELD: Wargear = {
	name: "Slabshield",
	abilities: [
		{
			name: "Slabshield",
			side: "defence",
			single: true,
			effects: [{ type: "wounds", value: 1 }],
		},
	],
	limit: { option: 0, takers: { count: 1, per: 1 }, each: 1, room: 1 },
	standard: [{ count: 1, per: 1 }],
};
const BRUTE_SHIELD: Wargear = {
	name: "Brute shield",
	abilities: [
		{
			name: "Brute shield",
			side: "defence",
			single: true,
			effects: [{ type: "invulnerable", value: 4 }],
		},
	],
	limit: { option: 0, takers: { count: 1, per: 1 }, each: 1, room: 1 },
	replaces: ["Slabshield"],
};
const shields = createSquad({ wargear: [BRUTE_SHIELD, SLABSHIELD] });

function getWargear(unit: BattleUnit, name: string): BattleWargear {
	const wargear = unit.wargear?.find((other) => other.name === name);
	if (!wargear) throw new Error(`The unit has no ${name}.`);
	return wargear;
}

/** The battlesuits, or another unit, with this many pieces of each wargear. */
function equip(counts: Record<string, number>, unit = createUnit(team)) {
	return Object.entries(counts).reduce(
		(equipped, [name, count]) =>
			setWargearCount(equipped, getWargear(equipped, name), count),
		unit,
	);
}

function getCount(unit: BattleUnit, name: string) {
	return getWargearCount(unit, getWargear(unit, name));
}

function getModel(unit: BattleUnit, name: string) {
	const model = unit.models.find((other) => other.name === name);
	if (!model) throw new Error(`The unit has no ${name}.`);
	return model;
}

describe("wargear", () => {
	it("comes with the datasheet, and the models carry none of it at first", () => {
		const unit = createUnit(team);

		expect(unit.wargear).toEqual([
			{ ...GUN_DRONE, id: "team-wargear-0", partId: "team", extra: 0 },
			{ ...SHIELD_DRONE, id: "team-wargear-1", partId: "team", extra: 0 },
			{ ...GUARDIAN_DRONE, id: "team-wargear-2", partId: "team", extra: 0 },
		]);
		// Units without any don't say so, like their datasheets.
		expect(createUnit(createSquad())).not.toHaveProperty("wargear");
	});

	it("is limited by the room that each model has for its option", () => {
		const unit = createUnit(team);

		expect(getMaxWargearCount(unit, getWargear(unit, "Shield drone"))).toBe(6);
		expect(getCount(equip({ "Shield drone": 10 }), "Shield drone")).toBe(6);

		const shielded = equip({ "Shield drone": 4 });
		expect(
			getMaxWargearCount(shielded, getWargear(shielded, "Gun drone")),
		).toBe(2);
		expect(getCount(equip({ "Gun drone": 5 }, shielded), "Gun drone")).toBe(2);
	});

	it("is limited to the models that its option names", () => {
		const unit = equip({ "Guardian drone": 3 });

		expect(getCount(unit, "Guardian drone")).toBe(1);
		// The player's own models can't take any, because no datasheet says that they can.
		const custom = {
			...unit,
			models: sortModels([...unit.models, createModel(unit)]),
		};
		expect(getMaxWargearCount(custom, getWargear(custom, "Shield drone"))).toBe(
			6,
		);
	});

	it("is left out if there's no room for it, the last first, until there is again", () => {
		const unit = equip({ "Gun drone": 3, "Shield drone": 3 });
		const smaller = setModelCount(unit, getModel(unit, "Shas'ui"), 1);

		expect(getCount(smaller, "Gun drone")).toBe(3);
		expect(getCount(smaller, "Shield drone")).toBe(1);

		const bigger = setModelCount(smaller, getModel(smaller, "Shas'ui"), 2);
		expect(getCount(bigger, "Shield drone")).toBe(3);
	});

	it("goes with the part of the unit that it belongs to", () => {
		const commander = createLeader({
			id: "commander",
			name: "Commander",
			wargear: [SHIELD_DRONE],
		});
		const led = attachUnit(createUnit(team), commander);

		expect(led.wargear?.map(({ id }) => id)).toEqual([
			"team-wargear-0",
			"team-wargear-1",
			"team-wargear-2",
			"commander-wargear-0",
		]);
		expect(led.wargear?.map((wargear) => getWargearName(led, wargear))).toEqual(
			[
				"Gun drone",
				"Shield drone (Battlesuits)",
				"Guardian drone",
				"Shield drone (Commander)",
			],
		);
		expect(detachUnit(led, "commander").wargear).toHaveLength(3);
		expect(
			detachUnit(attachUnit(createUnit(createSquad()), commander), "commander"),
		).not.toHaveProperty("wargear");
	});
});

describe("weapons of wargear", () => {
	it("are as many as the wargear that they come with", () => {
		const unit = createUnit(team);
		const gun = getWeapon(unit, "Gun drone");

		expect(getWeaponCount(unit, gun)).toBe(0);
		expect(getMaxWeaponCount(unit, gun)).toBe(6);

		const armed = setWeaponCount(unit, gun, 2);
		expect(getCount(armed, "Gun drone")).toBe(2);
		expect(getWeaponCount(armed, gun)).toBe(2);
		// The drones don't take the place of other weapons.
		expect(getWeaponCount(armed, getWeapon(armed, "Burst cannon"))).toBe(3);
		expect(getMaxWargearCount(armed, getWargear(armed, "Shield drone"))).toBe(
			4,
		);
	});

	it("attack with their own profile", () => {
		const unit = equip({ "Gun drone": 2 });
		const attacks = getAttackingWeapons(unit, "ranged").map(
			({ count, profile }) => [count, profile.skill],
		);

		expect(attacks).toEqual([
			[3, 3],
			[2, 5],
		]);
	});
});

describe("defending models", () => {
	it("have the extra wounds of the drones that they carry, and are lost first", () => {
		const groups = getModelGroups(equip({ "Shield drone": 2 }));

		expect(
			groups.map(({ id, name, count, wounds }) => [id, name, count, wounds]),
		).toEqual([
			["team-model-1+team-wargear-1", "Shas'ui + shield drone", 2, 5],
			["team-model-0", "Shas'vre", 1, 4],
		]);
	});

	it("each get a drone before any of them gets a second one", () => {
		const groups = getModelGroups(equip({ "Shield drone": 4 }));

		expect(
			groups.map(({ name, count, wounds }) => [name, count, wounds]),
		).toEqual([
			["Shas'ui + 2 shield drones", 1, 6],
			["Shas'ui + shield drone", 1, 5],
			["Shas'vre + shield drone", 1, 5],
		]);
	});

	it("don't give the simulation the wounds as a modifier", () => {
		const target = getTarget(equip({ "Shield drone": 6 }));

		expect(target.groups.map(({ wounds }) => wounds)).toEqual([6, 6]);
		expect(
			target.groups.flatMap(({ effects }) => effects).map(({ type }) => type),
		).not.toContain("wounds");
	});

	it("are protected by wargear that protects the whole unit once they carry it", () => {
		const guardian = {
			type: "woundRoll",
			value: -1,
			when: { attack: "ranged" },
		};

		expect(getTarget(createUnit(team)).effects).not.toContainEqual(guardian);
		expect(getTarget(equip({ "Guardian drone": 1 })).effects).toContainEqual(
			guardian,
		);
	});

	it("are worth less points for each wound, the drones' included", () => {
		const profile = { attacks: "1", strength: 20, ap: 6, damage: "1" };
		const attacker = createUnit(
			createSquad({
				weapons: [
					createWeapon({ profiles: [{ ...profile, keywords: ["TORRENT"] }] }),
				],
			}),
		);
		const defender = equip({ "Shield drone": 2 });
		const fight = getFight({
			attacker,
			defender,
			attackType: "ranged",
			situation: NO_SITUATION,
			stratagems: NO_STRATAGEMS,
			detachments: NO_DETACHMENTS,
		});
		if (!fight) throw new Error("The fight can't start.");

		// Three models that cost 80 points, with fourteen wounds between them.
		const result = simulate(fight, 200);
		const damage = result.groups.reduce(
			(sum, { damage }) => sum + damage.mean,
			0,
		);
		expect(getPointsLost(defender, result)).toBeCloseTo((damage * 80) / 14, 5);
	});
});

describe("wargear of some of the models", () => {
	it("only protects the models that carry it", () => {
		const target = getTarget(
			equip({ "Shield generator": 1 }, createUnit(suits)),
		);

		expect(
			target.groups.map(({ id, models, effects }) => [id, models, effects]),
		).toEqual([
			[
				"suits-model-1+suits-wargear-0",
				1,
				[{ type: "invulnerable", value: 4 }],
			],
			["suits-model-1", 1, []],
			["suits-model-0", 1, []],
		]);
		expect(target.effects).toEqual([]);
	});

	it("goes to the kind of model that its option names, for every so many models", () => {
		const squad = createSquad({
			models: [
				{
					name: "Trooper",
					count: 4,
					maxCount: 9,
					toughness: 4,
					wounds: 2,
					save: 3,
				},
				{
					name: "Gunner",
					count: 1,
					maxCount: 2,
					toughness: 4,
					wounds: 2,
					save: 3,
				},
			],
			wargear: [
				{
					...SHIELD_GENERATOR,
					limit: {
						option: 0,
						takers: { count: 1, per: 5, model: 1 },
						each: 1,
						room: 1,
					},
				},
			],
		});
		const unit = equip({ "Shield generator": 2 }, createUnit(squad));

		// The Troopers are lost first, but only the Gunner can take one, and only one for 5 models.
		expect(
			getModelGroups(unit).map(({ name, count }) => [name, count]),
		).toEqual([
			["Trooper", 4],
			["Gunner + shield generator", 1],
		]);
	});

	it("only changes the attacks of the weapons that its bearers use", () => {
		const attacks = (unit: BattleUnit, type: "ranged" | "melee") =>
			getAttackingWeapons(unit, type).map(({ id, count, effects }) => [
				id,
				count,
				effects.map(({ type }) => type),
			]);
		const unit = equip({ "Weapon support system": 1 }, createUnit(suits));

		expect(attacks(unit, "ranged")).toEqual([
			["suits-weapon-0", 1, ["ignoreHitModifiers"]],
			["suits-weapon-0", 2, []],
		]);
		expect(attacks(unit, "melee")).toEqual([["suits-weapon-3", 3, []]]);
		expect(
			attacks(
				equip({ "Weapon support system": 3 }, createUnit(suits)),
				"ranged",
			),
		).toEqual([["suits-weapon-0", 3, ["ignoreHitModifiers"]]]);
	});

	it("goes with the weapons that its bearers can have", () => {
		const unit = equip({ "Weapon support system": 1 }, createUnit(suits));
		const counts = (changed: BattleUnit) =>
			getAttackingWeapons(changed, "ranged").map(({ id, count, effects }) => [
				id,
				count,
				effects.length,
			]);

		// The bearer is a Shas'ui, and only the Shas'vre can take a plasma rifle.
		const plasma = setWeaponCount(unit, getWeapon(unit, "Plasma rifle"), 1);
		expect(counts(plasma)).toEqual([
			["suits-weapon-0", 1, 1],
			["suits-weapon-0", 1, 0],
			["suits-weapon-1", 1, 0],
		]);
		// Any of them can take a fusion blaster, which none of them has by default.
		const fusion = setWeaponCount(unit, getWeapon(unit, "Fusion blaster"), 3);
		expect(counts(fusion)).toEqual([
			["suits-weapon-2", 1, 1],
			["suits-weapon-2", 2, 0],
		]);
	});

	it("only changes the weapon that its rule names", () => {
		const krumpas: Wargear = {
			name: "Paired krumpas",
			abilities: [
				{
					name: "Paired krumpas",
					side: "attack",
					single: true,
					weapon: "Krumpa",
					effects: [
						{ type: "rerollHits", value: "failed" },
						{ type: "rerollWounds", value: "failed" },
					],
				},
			],
			limit: { option: 0, takers: { count: 1, per: 5 }, each: 1, room: 1 },
		};
		const nobs = createSquad({
			weapons: [
				createWeapon({ name: "Krumpa", type: "melee" }),
				createWeapon({ name: "Choppa", type: "melee", used: [0] }),
			],
			wargear: [krumpas],
		});
		const unit = equip({ "Paired krumpas": 1 }, createUnit(nobs));
		const choppa = setWeaponCount(unit, getWeapon(unit, "Choppa"), 1);

		expect(
			getAttackingWeapons(choppa, "melee").map(({ id, count, effects }) => [
				id,
				count,
				effects.length,
			]),
		).toEqual([
			["squad-weapon-0", 1, 2],
			["squad-weapon-0", 4, 0],
			["squad-weapon-1", 1, 0],
		]);
	});

	it("is summed up with the rest of the weapon in the results", () => {
		const attacker = equip({ "Weapon support system": 1 }, createUnit(suits));
		const fight = getFight({
			attacker,
			defender: createUnit(createSquad()),
			attackType: "ranged",
			situation: NO_SITUATION,
			stratagems: NO_STRATAGEMS,
			detachments: NO_DETACHMENTS,
		});
		if (!fight) throw new Error("The fight can't start.");

		const result = simulate(fight, 200);
		expect(fight.attack.weapons).toHaveLength(2);
		expect(result.weapons.map(({ id }) => id)).toEqual(["suits-weapon-0"]);
		// Three burst cannons with two attacks each.
		expect(result.weapons[0]?.attacks.mean).toBe(6);
		expect(result.attacks.mean).toBe(6);
	});
});

describe("wargear that the models share", () => {
	const six: Effect = { type: "changeToSix", value: 1, rolls: ["hit"] };
	// Any of the models can use it, once for each one that the unit has.
	const token: Wargear = {
		name: "Token",
		abilities: [
			{
				name: "Token",
				side: "attack",
				effects: [six],
				single: true,
				optional: true,
			},
		],
		pooled: true,
		limit: { option: 0, takers: { count: 1, per: 5 }, each: 1, room: 1 },
	};
	const squad = createSquad({ wargear: [token] });
	const getEffects = (unit: BattleUnit) =>
		getAttackingWeapons(unit, "melee").map(({ id, count, effects }) => [
			id,
			count,
			effects,
		]);

	it("changes the attacks of all of them, once for each piece", () => {
		const unit = createUnit(squad);
		expect(getEffects(unit)).toEqual([["squad-weapon-1", 5, []]]);
		expect(getMaxWargearCount(unit, getWargear(unit, "Token"))).toBe(1);

		const lucky = equip({ Token: 1 }, unit);
		expect(getEffects(lucky)).toEqual([["squad-weapon-1", 5, [six]]]);

		const bigger = setModelCount(lucky, getModel(lucky, "Trooper"), 10);
		expect(getMaxWargearCount(bigger, getWargear(bigger, "Token"))).toBe(2);
		expect(getEffects(equip({ Token: 2 }, bigger))).toEqual([
			["squad-weapon-1", 10, [six, six]],
		]);
	});

	it("adds up, unlike wargear that changes the whole unit once it has any", () => {
		const banner: Wargear = {
			name: "Token",
			abilities: [{ name: "Token", side: "attack", effects: [six] }],
			limit: { ...token.limit, takers: { count: 2 } },
		};
		const unit = createUnit(createSquad({ wargear: [banner] }));

		expect(getEffects(equip({ Token: 2 }, unit))).toEqual([
			["squad-weapon-1", 5, [six]],
		]);
	});

	it("does nothing for a character that leads them", () => {
		const led = attachUnit(createUnit(squad), createLeader());
		const unit = equip({ Token: 1 }, led);

		expect(getEffects(unit)).toEqual([
			["squad-weapon-1", 5, [six]],
			["leader-weapon-0", 1, []],
		]);
	});

	it("doesn't set the model apart that has it", () => {
		const unit = equip({ Token: 1 }, createUnit(squad));

		expect(
			getModelGroups(unit).map(({ name, count }) => [name, count]),
		).toEqual([["Trooper", 5]]);
	});

	it("is among the attacker's choices, but not the defender's", () => {
		const unit = createUnit(squad);
		const getNames = (side: "attack" | "defence") =>
			getWargearChoices(unit, side, "ranged").map(({ name }) => name);

		expect(getNames("attack")).toEqual(["Token"]);
		expect(getNames("defence")).toEqual([]);
	});

	it("is up to date in saved units", () => {
		const { pooled: _pooled, ...old } = token;
		const saved = equip({ Token: 1 }, createUnit({ ...squad, wargear: [old] }));
		const refreshed = refreshUnit(saved, new Map([[squad.id, squad]]));

		expect(getEffects(refreshed)).toEqual([["squad-weapon-1", 5, [six]]]);
	});
});

describe("wargear that the models have from the start", () => {
	it("is as much as the models have, however many there are", () => {
		const unit = createUnit(shields);
		expect(getCount(unit, "Slabshield")).toBe(5);
		expect(getCount(unit, "Brute shield")).toBe(0);

		const bigger = setModelCount(unit, getModel(unit, "Trooper"), 7);
		expect(getCount(bigger, "Slabshield")).toBe(7);
		expect(
			getModelGroups(bigger).map(({ name, count, wounds }) => [
				name,
				count,
				wounds,
			]),
		).toEqual([["Trooper + slabshield", 7, 3]]);
	});

	it("is given up for what replaces it, and taken back", () => {
		const unit = equip({ "Brute shield": 2 }, createUnit(shields));
		expect(getCount(unit, "Brute shield")).toBe(2);
		expect(getCount(unit, "Slabshield")).toBe(3);
		expect(getMaxWargearCount(unit, getWargear(unit, "Slabshield"))).toBe(3);
		expect(getMaxWargearCount(unit, getWargear(unit, "Brute shield"))).toBe(5);
		expect(
			getModelGroups(unit).map(({ name, count, wounds, effects }) => [
				name,
				count,
				wounds,
				effects,
			]),
		).toEqual([
			["Trooper + brute shield", 2, 2, [{ type: "invulnerable", value: 4 }]],
			["Trooper + slabshield", 3, 3, []],
		]);

		const returned = equip({ "Brute shield": 1 }, unit);
		expect(getCount(returned, "Brute shield")).toBe(1);
		expect(getCount(returned, "Slabshield")).toBe(4);
	});

	it("can be left out by the player", () => {
		const unit = equip({ Slabshield: 2 }, createUnit(shields));
		expect(getCount(unit, "Slabshield")).toBe(2);
		// The models have room for brute shields now, so they don't give up more slabshields.
		const shielded = equip({ "Brute shield": 3 }, unit);
		expect(getCount(shielded, "Brute shield")).toBe(3);
		expect(getCount(shielded, "Slabshield")).toBe(2);
	});
});

describe("wargear in place of weapons", () => {
	// Nobz can swap their shootas for paired krumpas, or for kombi-rokkits.
	const krumpas: Wargear = {
		name: "Paired krumpas",
		abilities: [
			{
				name: "Paired krumpas",
				side: "attack",
				single: true,
				weapon: "Krumpa",
				effects: [{ type: "rerollHits", value: "failed" }],
			},
		],
		limit: { option: 0, takers: { count: 1, per: 1 }, each: 1, room: 1 },
		replaces: ["Shoota"],
	};
	const nobz = createSquad({
		weapons: [
			createWeapon({ name: "Shoota" }),
			createWeapon({ name: "Kombi-rokkit", used: [0], replaces: ["Shoota"] }),
			createWeapon({ name: "Krumpa", type: "melee" }),
		],
		wargear: [krumpas],
	});
	// Terminators can swap their claws for a hammer and a storm shield together.
	const stormShield: Wargear = {
		name: "Storm shield",
		abilities: [
			{
				name: "Storm shield",
				side: "defence",
				single: true,
				effects: [{ type: "wounds", value: 1 }],
			},
		],
		limit: { option: 0, takers: { count: 1, per: 1 }, each: 1, room: 1 },
		comesWith: ["Hammer"],
	};
	const terminators = createSquad({
		weapons: [
			createWeapon({ name: "Claws", type: "melee" }),
			createWeapon({
				name: "Hammer",
				type: "melee",
				used: [0],
				replaces: ["Claws"],
			}),
		],
		wargear: [stormShield],
	});
	// Others give up a fist and a storm bolter for them: the hammer replaces the fist, the shield the bolter.
	const deathwatch = createSquad({
		weapons: [
			createWeapon({ name: "Storm bolter" }),
			createWeapon({ name: "Fist", type: "melee" }),
			createWeapon({
				name: "Hammer",
				type: "melee",
				used: [0],
				replaces: ["Fist"],
			}),
		],
		wargear: [{ ...stormShield, replaces: ["Storm bolter"] }],
	});

	function getCounts(unit: BattleUnit) {
		return Object.fromEntries([
			...unit.weapons.map((weapon) => [
				weapon.name,
				getWeaponCount(unit, weapon),
			]),
			...(unit.wargear ?? []).map((wargear) => [
				wargear.name,
				getWargearCount(unit, wargear),
			]),
		]);
	}

	it("takes the place of the weapons that it replaces, which come back without it", () => {
		const unit = equip({ "Paired krumpas": 2 }, createUnit(nobz));
		expect(getCounts(unit)).toEqual({
			Shoota: 3,
			"Kombi-rokkit": 0,
			Krumpa: 5,
			"Paired krumpas": 2,
		});
		expect(getMaxWeaponCount(unit, getWeapon(unit, "Shoota"))).toBe(3);

		const returned = equip({ "Paired krumpas": 1 }, unit);
		expect(getWeaponCount(returned, getWeapon(returned, "Shoota"))).toBe(4);
	});

	it("leaves no room for what else replaces those weapons", () => {
		const unit = equip({ "Paired krumpas": 1 }, createUnit(nobz));
		const kombi = setWeaponCount(unit, getWeapon(unit, "Kombi-rokkit"), 2);
		expect(getCounts(kombi)).toMatchObject({ Shoota: 2, "Kombi-rokkit": 2 });
		expect(getMaxWeaponCount(kombi, getWeapon(kombi, "Kombi-rokkit"))).toBe(4);

		// The models that took kombi-rokkits keep them.
		const returned = equip({ "Paired krumpas": 0 }, kombi);
		expect(getCounts(returned)).toMatchObject({
			Shoota: 3,
			"Kombi-rokkit": 2,
		});
	});

	it("gives back the weapons that it replaced when the unit is too small for it", () => {
		const takers = { count: 1, per: 5 };
		const unit = createUnit({
			...nobz,
			wargear: [{ ...krumpas, limit: { ...krumpas.limit, takers } }],
		});
		const resize = (resized: BattleUnit, count: number) => {
			const [model] = resized.models;
			if (!model) throw new Error("The unit has no models.");
			return setModelCount(resized, model, count);
		};

		const armed = equip({ "Paired krumpas": 2 }, resize(unit, 10));
		expect(getCounts(armed)).toMatchObject({
			Shoota: 8,
			"Paired krumpas": 2,
		});
		expect(getCounts(resize(armed, 5))).toMatchObject({
			Shoota: 4,
			"Paired krumpas": 1,
		});
	});

	it("is taken by models that have given up their weapons already", () => {
		const unit = createUnit(nobz);
		const unarmed = setWeaponCount(unit, getWeapon(unit, "Shoota"), 4);
		const taken = equip({ "Paired krumpas": 1 }, unarmed);
		expect(getWeaponCount(taken, getWeapon(taken, "Shoota"))).toBe(4);
	});

	it("comes with the weapons of its choice, which take the place of others", () => {
		const unit = equip({ "Storm shield": 2 }, createUnit(terminators));
		expect(getCounts(unit)).toEqual({ Claws: 3, Hammer: 2, "Storm shield": 2 });
		expect(
			getModelGroups(unit).map(({ name, count }) => [name, count]),
		).toEqual([
			["Trooper + storm shield", 2],
			["Trooper", 3],
		]);

		const fewer = equip({ "Storm shield": 1 }, unit);
		expect(getCounts(fewer)).toEqual({
			Claws: 4,
			Hammer: 1,
			"Storm shield": 1,
		});
	});

	it("goes with the weapon that it comes with", () => {
		const unit = createUnit(terminators);
		const armed = setWeaponCount(unit, getWeapon(unit, "Hammer"), 3);
		expect(getCounts(armed)).toEqual({
			Claws: 2,
			Hammer: 3,
			"Storm shield": 3,
		});

		const unarmed = setWeaponCount(armed, getWeapon(armed, "Hammer"), 1);
		expect(getCounts(unarmed)).toEqual({
			Claws: 4,
			Hammer: 1,
			"Storm shield": 1,
		});
	});

	it("replaces the weapons that the weapons with it don't", () => {
		const unit = equip({ "Storm shield": 1 }, createUnit(deathwatch));
		expect(getCounts(unit)).toEqual({
			"Storm bolter": 4,
			Fist: 4,
			Hammer: 1,
			"Storm shield": 1,
		});

		const armed = setWeaponCount(unit, getWeapon(unit, "Hammer"), 2);
		expect(getCounts(armed)).toEqual({
			"Storm bolter": 3,
			Fist: 3,
			Hammer: 2,
			"Storm shield": 2,
		});

		const returned = equip({ "Storm shield": 0 }, armed);
		expect(getCounts(returned)).toEqual({
			"Storm bolter": 5,
			Fist: 5,
			Hammer: 0,
			"Storm shield": 0,
		});
	});

	it("comes with a weapon that gives up weapons of other types too", () => {
		// The hammer replaces both the fist and the storm bolter, so the storm shield only comes with it.
		const squad = createSquad({
			weapons: [
				createWeapon({ name: "Storm bolter" }),
				createWeapon({ name: "Fist", type: "melee" }),
				createWeapon({
					name: "Hammer",
					type: "melee",
					used: [0],
					replaces: ["Fist", "Storm bolter"],
				}),
			],
			wargear: [stormShield],
		});
		const unit = equip({ "Storm shield": 2 }, createUnit(squad));
		expect(getCounts(unit)).toEqual({
			"Storm bolter": 3,
			Fist: 3,
			Hammer: 2,
			"Storm shield": 2,
		});

		const returned = equip({ "Storm shield": 0 }, unit);
		expect(getCounts(returned)).toEqual({
			"Storm bolter": 5,
			Fist: 5,
			Hammer: 0,
			"Storm shield": 0,
		});
	});

	it("is among the attacker's choices while the models carry it instead of their weapons", () => {
		const names = (unit: BattleUnit, type: "ranged" | "melee") =>
			getWargearChoices(unit, "attack", type).map(({ name }) => name);
		const unit = equip({ "Storm shield": 1 }, createUnit(deathwatch));

		expect(names(unit, "ranged")).toEqual(["Storm shield"]);
		// The hammer takes the place of the fist.
		expect(names(unit, "melee")).toEqual([]);
		expect(names(createUnit(deathwatch), "ranged")).toEqual([]);
	});
});

describe("the choices of wargear", () => {
	it("are what helps the side, and what the models carry besides", () => {
		const names = (
			unit: BattleUnit,
			...args: ["attack" | "defence", "ranged" | "melee"]
		) => getWargearChoices(unit, ...args).map(({ name }) => name);
		const unit = createUnit(team);

		expect(names(unit, "defence", "ranged")).toEqual([
			"Shield drone",
			"Guardian drone",
		]);
		expect(names(unit, "defence", "melee")).toEqual(["Shield drone"]);
		expect(names(unit, "attack", "ranged")).toEqual([]);

		const carried = equip({ "Gun drone": 1, "Shield drone": 1 });
		expect(names(carried, "defence", "melee")).toEqual([
			"Gun drone",
			"Shield drone",
		]);
		// Gun drones are among the ranged weapons.
		expect(names(carried, "attack", "ranged")).toEqual(["Shield drone"]);
		// Nothing that the models can carry changes their melee attacks.
		expect(names(carried, "attack", "melee")).toEqual([]);
	});

	it("leave out what the models carry if it takes no room from what helps the side", () => {
		const names = (unit: BattleUnit, side: "attack" | "defence") =>
			getWargearChoices(unit, side, "melee").map(({ name }) => name);
		const unit = createUnit(shields);

		expect(names(unit, "defence")).toEqual(["Brute shield", "Slabshield"]);
		expect(names(unit, "attack")).toEqual([]);
	});
});

describe("saved units", () => {
	const datasheets = new Map([[team.id, team]]);

	it("get the wargear that their datasheets have now, and its weapons", () => {
		const { wargear: _wargear, ...old } = team;
		const saved = createUnit({ ...old, weapons: team.weapons.slice(0, 1) });

		const refreshed = refreshUnit(saved, datasheets);
		expect(refreshed.wargear).toEqual(createUnit(team).wargear);
		expect(refreshed.weapons.map(({ name }) => name)).toEqual([
			"Burst cannon",
			"Gun drone",
		]);
		expect(getWeaponCount(refreshed, getWeapon(refreshed, "Gun drone"))).toBe(
			0,
		);
	});

	it("keep the wargear that the player chose, with its latest rules", () => {
		const unit = equip({ "Shield drone": 2 });
		expect(refreshUnit(unit, datasheets)).toBe(unit);

		const changed: Unit = {
			...team,
			wargear: [
				GUN_DRONE,
				{ ...SHIELD_DRONE, limit: { ...SHIELD_DRONE.limit, each: 1 } },
				GUARDIAN_DRONE,
			],
		};
		const refreshed = refreshUnit(unit, new Map([[team.id, changed]]));
		expect(getWargear(refreshed, "Shield drone").limit.each).toBe(1);
		expect(getCount(refreshed, "Shield drone")).toBe(2);
	});

	it("get the wargear that their models have from the start", () => {
		const { standard: _standard, ...old } = SLABSHIELD;
		const saved = createUnit({ ...shields, wargear: [BRUTE_SHIELD, old] });
		expect(getCount(saved, "Slabshield")).toBe(0);

		const refreshed = refreshUnit(saved, new Map([[shields.id, shields]]));
		expect(getCount(refreshed, "Slabshield")).toBe(5);
	});
});

describe("shared fights", () => {
	const datasheets = new Map([[team.id, team]]);
	const createBattle = (
		attacker: BattleUnit,
		defender: BattleUnit,
	): Battle => ({
		attacker,
		defender,
		attackType: "ranged",
		situation: NO_SITUATION,
		stratagems: NO_STRATAGEMS,
		detachments: NO_DETACHMENTS,
	});

	it("keep the wargear that the player chose", () => {
		const battle = createBattle(
			equip({ "Gun drone": 2 }),
			equip({ "Shield drone": 3 }),
		);
		const shared = JSON.parse(
			JSON.stringify(describeFight(battle, datasheets, new Map())),
		);

		expect(rebuildFight(shared, datasheets, new Map())).toEqual(
			JSON.parse(JSON.stringify(battle)),
		);
	});

	it("that were shared before the datasheets had wargear get it", () => {
		const { wargear: _wargear, ...old } = team;
		const unit = createUnit(old);
		const [trooper] = unit.models;
		if (!trooper) throw new Error("The unit has no models.");
		const shared = describeFight(
			createBattle(unit, setModelCount(unit, trooper, 4)),
			new Map([[team.id, old]]),
			new Map(),
		);

		const { attacker, defender } = rebuildFight(shared, datasheets, new Map());
		expect(attacker?.wargear).toEqual(createUnit(team).wargear);
		expect(defender?.wargear).toEqual(createUnit(team).wargear);
		expect(defender?.models.map(({ count }) => count)).toEqual([4, 1]);
	});
});
