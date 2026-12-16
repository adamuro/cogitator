import { describe, expect, test } from "@jest/globals";
import type { Unit } from "@/catalogue/types";
import type { Effect } from "@/simulation/effects";
import type { Situation } from "@/simulation/types";
import { NO_DETACHMENTS } from "../detachments";
import { drawSidearms, holsterSidearms } from "../engagement";
import {
	getAttackingWeapons,
	getFight,
	getFightFacts,
	getRelevantSituation,
	getUsableProfiles,
	NO_SITUATION,
} from "../simulation";
import { NO_STRATAGEMS } from "../stratagems";
import type { BattleUnit } from "../types";
import {
	attachUnit,
	createUnit,
	getWeaponCount,
	setModelCount,
	setWeaponCount,
} from "../unit";
import { createLeader, createSquad, createWeapon, getWeapon } from "./fixtures";

const ENGAGED = { attackerEngaged: true };
const ELSEWHERE = { attackerEngaged: true, engagedElsewhere: true };

/** A weapon with these abilities, or with a profile for each list of them. */
function arm(
	name: string,
	keywords: string[] | string[][],
	weapon: Parameters<typeof createWeapon>[0] = {},
) {
	const [profile] = createWeapon().profiles;
	if (!profile) throw new Error("The weapon needs a profile.");
	const lists = keywords.every((list) => typeof list === "string")
		? [keywords]
		: keywords;
	return createWeapon({
		name,
		profiles: lists.map((list) => ({ ...profile, keywords: [...list] })),
		...weapon,
	});
}

const rifle = arm("Rifle", ["HEAVY"]);
const launcher = arm("Launcher", [["BLAST 2"], ["MELTA 2"]]);
const pistol = arm("Pistol", ["PISTOL"], { used: [0], carried: [1] });
const plasma = arm("Plasma pistol", ["PISTOL"], {
	used: [0],
	replaces: ["Pistol"],
	limit: { offered: [{ count: 1 }] },
});
const knife = createWeapon({ name: "Knife", type: "melee" });

const troopers = createSquad({ weapons: [rifle, pistol, plasma, knife] });
const tank = createSquad({
	id: "tank",
	name: "Tank",
	keywords: ["VEHICLE"],
	weapons: [
		rifle,
		launcher,
		arm("Cannon", ["BLAST"]),
		arm("Pistol", ["CLOSE-QUARTERS"]),
	],
});

/** What a unit shoots with, as its name, count and abilities. */
function getShooting(
	unit: BattleUnit,
	situation: Partial<Situation> = {},
): [string, number, string[]][] {
	return getAttackingWeapons(unit, "ranged", {
		...NO_SITUATION,
		...situation,
	}).map(({ id, count, profile }) => [
		unit.weapons.find((weapon) => weapon.id === id)?.name ?? id,
		count,
		profile.keywords,
	]);
}

const getNames = (unit: BattleUnit, situation: Partial<Situation> = {}) =>
	getShooting(unit, situation).map(([name]) => name);

describe("a unit that's engaged", () => {
	test("only shoots with the pistols that its models carry", () => {
		const unit = createUnit(troopers);

		expect(getShooting(unit)).toEqual([["Rifle", 5, ["HEAVY"]]]);
		expect(getShooting(unit, ENGAGED)).toEqual([["Pistol", 5, ["PISTOL"]]]);
		// It can't shoot at anything that it isn't engaged with.
		expect(getShooting(unit, ELSEWHERE)).toEqual([]);
	});

	test("can shoot with what a rule turns into a pistol", () => {
		const closeQuarters: Effect = {
			type: "keyword",
			value: "CLOSE-QUARTERS",
			when: { weapon: "NON-BLAST" },
		};
		const unit = createUnit(
			createSquad({
				weapons: [rifle, arm("Cannon", ["BLAST"]), pistol],
				abilities: [
					{ name: "Point-Blank", side: "attack", effects: [closeQuarters] },
				],
			}),
		);

		expect(getNames(unit, ENGAGED)).toEqual(["Rifle", "Pistol"]);
	});

	test("shoots with everything but Blast if it's a Monster or a Vehicle", () => {
		const unit = createUnit(tank);

		// The launcher has another profile, which is used for as long as the chosen one can't be.
		expect(getShooting(unit, ENGAGED)).toEqual([
			["Rifle", 5, ["HEAVY"]],
			["Launcher", 5, ["MELTA 2"]],
			["Pistol", 5, ["CLOSE-QUARTERS"]],
		]);
		expect(getShooting(unit, ELSEWHERE)).toEqual(getShooting(unit));
	});

	test("can use Blast with rules for that, or without the ability", () => {
		const getWith = (effect: Effect) =>
			getNames(
				createUnit({
					...tank,
					abilities: [
						{
							name: "Siege Shield",
							side: "attack",
							effects: [effect],
							weapon: "Cannon",
						},
					],
				}),
				ENGAGED,
			);

		expect(getWith({ type: "engagedBlast" })).toContain("Cannon");
		expect(getWith({ type: "lostKeyword", value: "BLAST" })).toContain(
			"Cannon",
		);
		expect(getWith({ type: "hitRoll", value: 1 })).not.toContain("Cannon");
	});

	test("can have parts that are Monsters or Vehicles, and others that aren't", () => {
		const unit = attachUnit(
			createUnit(tank),
			createLeader({ weapons: [rifle, pistol] }),
		);

		expect(getNames(unit, ENGAGED)).toEqual([
			"Rifle",
			"Launcher",
			"Pistol",
			"Pistol",
		]);
	});

	test("fights as always", () => {
		const unit = createUnit(troopers);

		expect(
			getAttackingWeapons(unit, "melee", { ...NO_SITUATION, ...ENGAGED }),
		).toEqual(getAttackingWeapons(unit, "melee"));
	});
});

test("nothing with Blast shoots at a target that's engaged with others", () => {
	expect(getNames(createUnit(tank), { targetEngaged: true })).toEqual([
		"Rifle",
		"Launcher",
		"Pistol",
	]);
	expect(
		getNames(createUnit(createSquad({ weapons: [arm("Cannon", ["BLAST"])] })), {
			targetEngaged: true,
		}),
	).toEqual([]);
});

test("the profiles that a weapon can be used with start with the chosen one", () => {
	const unit = createUnit(tank);
	const getUsable = (name: string, situation: Partial<Situation> = {}) =>
		getUsableProfiles(unit, getWeapon(unit, name), {
			...NO_SITUATION,
			...situation,
		});

	expect(getUsable("Launcher")).toEqual([0, 1]);
	expect(getUsable("Launcher", ENGAGED)).toEqual([1]);
	expect(getUsable("Cannon", ENGAGED)).toEqual([]);
});

describe("sidearms", () => {
	const getCounts = (unit: BattleUnit) =>
		unit.weapons
			.filter(({ type }) => type === "ranged")
			.map((weapon) => getWeaponCount(unit, weapon));
	/** Changes how many of a weapon there are while the sidearms are drawn, as the panel does. */
	const change = (unit: BattleUnit, name: string, count: number) => {
		const drawn = drawSidearms(unit);
		return holsterSidearms(
			unit,
			drawn,
			setWeaponCount(drawn, getWeapon(drawn, name), count),
		);
	};

	test("are only drawn if there are any", () => {
		const unarmed = createUnit(createSquad());
		const drawn = drawSidearms(createUnit(troopers));

		expect(drawSidearms(unarmed)).toBe(unarmed);
		// Monsters and Vehicles use them all the time.
		const monster = createUnit({ ...troopers, keywords: ["MONSTER"] });
		expect(drawSidearms(monster)).toBe(monster);
		expect(drawSidearms(drawn)).toBe(drawn);
	});

	test("are as many as the models carry", () => {
		const unit = createUnit(troopers);
		const [trooper] = unit.models;
		if (!trooper) throw new Error("The squad has no models.");

		expect(getCounts(drawSidearms(unit))).toEqual([5, 5, 0]);
		expect(getCounts(drawSidearms(setModelCount(unit, trooper, 8)))).toEqual([
			8, 8, 0,
		]);
	});

	test("start with the other pistols that the player has chosen", () => {
		const unit = createUnit(troopers);
		const chosen = setWeaponCount(unit, getWeapon(unit, "Plasma pistol"), 1);

		expect(getCounts(drawSidearms(chosen))).toEqual([5, 4, 1]);
	});

	test("are left out if the models gave them up for something else", () => {
		const sword = createWeapon({
			name: "Sword",
			type: "melee",
			used: [0],
			replaces: ["Pistol"],
			limit: { offered: [{ count: 5 }] },
		});
		const unit = createUnit(
			createSquad({ weapons: [rifle, pistol, knife, sword] }),
		);
		const swords = setWeaponCount(unit, getWeapon(unit, "Sword"), 2);

		expect(getCounts(drawSidearms(swords))).toEqual([5, 3]);
	});

	test("have counts of their own, which don't change what the unit uses otherwise", () => {
		const unit = createUnit(troopers);
		const changed = change(unit, "Plasma pistol", 1);

		expect(getCounts(changed)).toEqual(getCounts(unit));
		expect(getCounts(drawSidearms(changed))).toEqual([5, 4, 1]);
		// Once the player has changed them, the other counts don't matter any more.
		const back = change(changed, "Plasma pistol", 0);
		const chosen = setWeaponCount(back, getWeapon(back, "Plasma pistol"), 1);
		expect(getCounts(drawSidearms(chosen))).toEqual([5, 5, 0]);
	});

	test("leave the unit as it was if nothing changed", () => {
		const unit = createUnit(troopers);
		const drawn = drawSidearms(unit);

		expect(JSON.stringify(holsterSidearms(unit, drawn, drawn))).toBe(
			JSON.stringify(unit),
		);
	});

	test("keep what else the player changed about them", () => {
		const unit = createUnit(troopers);
		const drawn = drawSidearms(unit);
		const effects: Effect[] = [{ type: "strength", value: 1 }];
		const changed = holsterSidearms(unit, drawn, {
			...drawn,
			weapons: drawn.weapons
				.map((weapon) =>
					weapon.name === "Pistol" ? { ...weapon, effects } : weapon,
				)
				.reverse(),
		});

		expect(changed.weapons.map(({ name }) => name)).toEqual([
			"Knife",
			"Plasma pistol",
			"Pistol",
			"Rifle",
		]);
		expect(getWeapon(changed, "Pistol")).toEqual({
			...getWeapon(unit, "Pistol"),
			effects,
		});
	});
});

describe("the facts of a fight", () => {
	const createBattle = (
		attacker: Unit,
		defender: Unit,
		situation: Partial<Situation>,
	) => ({
		attacker: createUnit(attacker),
		defender: createUnit(defender),
		attackType: "ranged" as const,
		situation: { ...NO_SITUATION, ...situation },
		stratagems: NO_STRATAGEMS,
		detachments: NO_DETACHMENTS,
	});
	const getTrue = (...fight: Parameters<typeof createBattle>) =>
		Object.entries(getFightFacts(createBattle(...fight)))
			.filter(([, isTrue]) => isTrue)
			.map(([fact]) => fact)
			.sort();

	test("follow from what the attacker is engaged with", () => {
		expect(getTrue(troopers, tank, ENGAGED)).toEqual([
			"attackerEngaged",
			"halfRange",
		]);
		// Only Monsters and Vehicles can shoot at other units than the one that they're engaged with.
		expect(getTrue(troopers, tank, ELSEWHERE)).toEqual([
			"attackerEngaged",
			"halfRange",
		]);
		expect(getTrue(tank, troopers, ELSEWHERE)).toEqual([
			"attackerEngaged",
			"engagedElsewhere",
		]);
	});

	test("leave out what an engaged unit can't do", () => {
		expect(
			getTrue(troopers, tank, {
				...ENGAGED,
				snapShooting: true,
				indirect: true,
			}),
		).toEqual(["attackerEngaged", "halfRange"]);
	});

	test("only let others be engaged with a Monster or a Vehicle", () => {
		const situation = { targetEngaged: true };

		expect(getTrue(troopers, tank, situation)).toEqual(["targetEngaged"]);
		expect(getTrue(tank, troopers, situation)).toEqual([]);
		expect(getTrue(tank, tank, { ...situation, ...ENGAGED })).not.toContain(
			"targetEngaged",
		);
		expect(getTrue(tank, tank, { ...situation, ...ELSEWHERE })).toContain(
			"targetEngaged",
		);
	});

	test("don't matter in a fight", () => {
		expect(
			getFightFacts({
				...createBattle(tank, tank, { ...ELSEWHERE, targetEngaged: true }),
				attackType: "melee",
			}),
		).toEqual(NO_SITUATION);
	});

	test("can leave nothing to simulate", () => {
		const unarmed = createSquad({ weapons: [rifle] });

		expect(getFight(createBattle(unarmed, tank, {}))).not.toBeNull();
		expect(getFight(createBattle(unarmed, tank, ENGAGED))).toBeNull();
	});

	test("are offered where they make a difference", () => {
		const getOffered = (
			attacker: Unit,
			situation: Partial<Situation>,
		): string[] => {
			const battle = createBattle(attacker, troopers, situation);
			const facts = getFightFacts(battle);
			return getRelevantSituation(
				getAttackingWeapons(battle.attacker, "ranged", facts),
				facts,
				[battle.attacker, battle.defender],
			);
		};

		expect(getOffered(troopers, {})).toEqual([
			"steady",
			"attackerEngaged",
			"plungingFire",
			"snapShooting",
		]);
		expect(getOffered(troopers, ENGAGED)).toEqual([
			"attackerEngaged",
			"plungingFire",
		]);
		expect(getOffered(tank, ENGAGED)).toContain("engagedElsewhere");
		// The player can always go back, even if nothing can shoot.
		expect(getOffered(createSquad({ weapons: [rifle] }), ENGAGED)).toEqual([
			"attackerEngaged",
		]);
	});
});
