import { describe, expect, test } from "@jest/globals";
import type { ArmyRule, Unit, Weapon } from "@/catalogue/types";
import { simulate } from "@/simulation/simulate";
import type { AttackType } from "@/simulation/types";
import {
	findLoadout,
	getAttackingArmy,
	getRankedArmies,
	getRankedBattle,
	getRankedUnits,
	type Ranking,
	rankUnit,
	sortRankings,
} from "../ranking";
import { EMPTY_BATTLE } from "../sides";
import { getFight } from "../simulation";
import type {
	Battle,
	BattleDetachment,
	BattleStratagem,
	BattleUnit,
} from "../types";
import { createUnit, getWeaponCount } from "../unit";
import { createSquad, createWeapon, getWeapon } from "./fixtures";

const PROFILE = { skill: 3, keywords: [] };
const RIFLE = { ...PROFILE, attacks: "2", strength: 4, ap: 1, damage: "1" };
const PLASMA = { ...PROFILE, attacks: "1", strength: 8, ap: 3, damage: "2" };
const AXE = { ...PROFILE, attacks: "3", strength: 6, ap: 3, damage: "2" };

/** Tough models, which weak weapons hardly hurt. */
const target = createUnit(
	createSquad({
		id: "target",
		name: "Target",
		models: [
			{
				name: "Brute",
				count: 5,
				maxCount: 5,
				toughness: 6,
				wounds: 3,
				save: 2,
			},
		],
	}),
);

/** A sergeant and four troopers, each with a rifle and a knife, and whatever else is given. */
function createTroop(weapons: Partial<Weapon>[]): Unit {
	return createSquad({
		models: [
			{
				name: "Sergeant",
				count: 1,
				maxCount: 1,
				toughness: 4,
				wounds: 2,
				save: 3,
			},
			{
				name: "Trooper",
				count: 4,
				maxCount: 9,
				toughness: 4,
				wounds: 2,
				save: 3,
			},
		],
		weapons: [
			createWeapon({ profiles: [RIFLE], used: [1, 1] }),
			createWeapon({ name: "Knife", type: "melee", used: [1, 1] }),
			...weapons.map((weapon) => createWeapon({ used: [0, 0], ...weapon })),
		],
	});
}

/** Only the sergeant can take it. */
const SERGEANT = { offered: [{ count: 1, model: 0 }] };
/** Any number of models can take it. */
const ANYONE = { offered: [{ count: 1, per: 1 }] };

function createBattle(attackType: AttackType = "ranged"): Battle {
	return { ...EMPTY_BATTLE, defender: target, attackType };
}

function equip(unit: Unit, attackType?: AttackType): BattleUnit {
	return findLoadout(createBattle(attackType), createUnit(unit));
}

function count(unit: BattleUnit, name: string) {
	return getWeaponCount(unit, getWeapon(unit, name));
}

describe("the units of an army that are ranked", () => {
	test("leave out allies, and characters that lead units", () => {
		const squad = createSquad();
		const knight = createSquad({ id: "knight", keywords: ["CHARACTER"] });
		const leader = createSquad({ id: "leader", leads: ["squad"] });
		const ally = createSquad({
			id: "ally",
			faction: "Other",
			armies: ["Other"],
			allyOf: ["Faction"],
		});

		expect(
			getRankedUnits([squad, knight, leader, ally], "Faction").map(
				({ id }) => id,
			),
		).toEqual(["squad", "knight"]);
	});

	test("are those of a chapter and of the faction that it belongs to", () => {
		const marine = createSquad({
			id: "marine",
			faction: "Space Marines",
			armies: ["Space Marines", "Black Templars", "Blood Angels"],
		});
		const librarian = createSquad({
			id: "librarian",
			faction: "Space Marines",
			armies: ["Space Marines", "Blood Angels"],
		});
		const templar = createSquad({
			id: "templar",
			faction: "Black Templars",
			armies: ["Space Marines", "Black Templars"],
		});
		const units = [marine, librarian, templar];
		const getIds = (army: string) =>
			getRankedUnits(units, army).map(({ id }) => id);

		expect(getIds("Black Templars")).toEqual(["marine", "templar"]);
		expect(getIds("Space Marines")).toEqual(["marine", "librarian"]);
	});
});

describe("the army that is ranked", () => {
	const marine = createSquad({
		id: "marine",
		faction: "Space Marines",
		armies: ["Space Marines", "Black Templars"],
	});
	const templar = createSquad({
		id: "templar",
		faction: "Black Templars",
		armies: ["Space Marines", "Black Templars"],
	});
	const knight = createSquad({
		id: "knight",
		faction: "Knights",
		armies: ["Knights"],
	});
	const leader = createSquad({
		id: "leader",
		faction: "Leaders",
		armies: ["Leaders"],
		leads: ["marine"],
	});
	const units = [marine, templar, knight, leader];
	const createDetachment = (army: string): BattleDetachment => ({
		id: army,
		name: `${army} detachment`,
		army,
		abilities: [],
		enhancements: [],
	});
	const createAttack = (attacker: BattleUnit, army: string): Battle => ({
		...createBattle(),
		attacker,
		detachments: { attacker: [createDetachment(army)], defender: [] },
	});
	const getDetachments = (battle: Battle, army: string) =>
		getRankedBattle(battle, units, army, "ranged").detachments.attacker.map(
			(detachment) => detachment.army,
		);

	test("is one that has units to rank", () => {
		expect(getRankedArmies(units)).toEqual([
			"Black Templars",
			"Knights",
			"Space Marines",
		]);
	});

	test("is the attacker's at first, also if that's a chapter or takes it as an ally", () => {
		const getArmy = (unit: Unit, army: string, organised: string) =>
			getAttackingArmy(createAttack(createUnit(unit, army), organised), units);

		expect(getArmy(marine, "Black Templars", "Space Marines")).toBe(
			"Black Templars",
		);
		expect(getArmy(knight, "Knights", "Space Marines")).toBe("Space Marines");
	});

	test("keeps the detachments of the attacker if it can have them", () => {
		const attack = createAttack(createUnit(marine), "Space Marines");

		expect(getDetachments(attack, "Space Marines")).toEqual(["Space Marines"]);
		expect(getDetachments(attack, "Black Templars")).toEqual(["Space Marines"]);
		expect(getDetachments(attack, "Knights")).toEqual([]);
	});

	test("attacks in the chosen way, without the others", () => {
		const other = { ...EMPTY_BATTLE, attacker: createUnit(marine) };
		const attack = createAttack(createUnit(marine), "Space Marines");
		const battle = getRankedBattle(
			{ ...attack, others: [other] },
			units,
			"Knights",
			"melee",
		);

		const { attacker } = attack;
		expect(battle).toEqual({ ...createBattle("melee"), attacker });
	});
});

describe("the order of ranked units", () => {
	const rank = (name: string, needed: number | null, damage = 1): Ranking => ({
		unit: createUnit(createSquad({ name })),
		weapons: [],
		points: needed === null ? null : 100,
		needed,
		destroyed: 0,
		damage,
	});
	const getNames = (rankings: (Ranking | null)[]) =>
		sortRankings(rankings).map(({ unit }) => unit.parts[0]?.name);

	test("starts with those of which the fewest points destroy the target", () => {
		const rankings = [
			rank("Unknown", null, 2),
			rank("Dear", 900),
			rank("Stronger unknown", null, 5),
			rank("Cheap", 200),
		];

		expect(getNames(rankings)).toEqual([
			"Cheap",
			"Dear",
			"Stronger unknown",
			"Unknown",
		]);
	});

	test("leaves out those that can't hurt the target", () => {
		const harmless = rank("Harmless", Number.POSITIVE_INFINITY, 0);

		expect(getNames([null, harmless, rank("Cheap", 200)])).toEqual(["Cheap"]);
	});
});

describe("the loadout of a ranked unit", () => {
	test("has a better weapon for one model than the one that all of them can take", () => {
		const shotgun = { ...RIFLE, attacks: "4" };
		const unit = equip(
			createTroop([
				{
					name: "Shotgun",
					profiles: [shotgun],
					replaces: ["Rifle"],
					limit: ANYONE,
				},
				{
					name: "Plasma gun",
					profiles: [PLASMA],
					replaces: ["Rifle"],
					limit: { offered: [{ count: 1 }] },
				},
			]),
		);

		expect(count(unit, "Plasma gun")).toBe(1);
		expect(count(unit, "Shotgun")).toBe(4);
	});

	test("has the weapons that do the most damage to the target", () => {
		const unit = equip(
			createTroop([
				{
					name: "Plasma gun",
					profiles: [PLASMA],
					replaces: ["Rifle"],
					limit: ANYONE,
				},
				{
					name: "Pea shooter",
					profiles: [{ ...RIFLE, attacks: "1", ap: 0 }],
					replaces: ["Rifle"],
					limit: ANYONE,
				},
			]),
		);

		expect(count(unit, "Plasma gun")).toBe(5);
		expect(count(unit, "Rifle")).toBe(0);
		expect(count(unit, "Pea shooter")).toBe(0);
	});

	test("is better by small differences that a closer look confirms", () => {
		// It's only better for one model, which the first trial can't tell apart from luck.
		const masterRifle = { ...RIFLE, ap: 2, damage: "2" };
		const unit = equip(
			createTroop([
				{
					name: "Master rifle",
					profiles: [masterRifle],
					replaces: ["Rifle"],
					limit: SERGEANT,
				},
			]),
		);

		expect(count(unit, "Master rifle")).toBe(1);
	});

	test("has the weapons that models give up nothing for, even if they add little", () => {
		const unit = equip(
			createTroop([
				{
					name: "Grenade launcher",
					profiles: [{ ...RIFLE, attacks: "1", ap: 0 }],
					limit: SERGEANT,
				},
			]),
		);

		expect(count(unit, "Grenade launcher")).toBe(1);
	});

	test("gives weapons to units that start without any for this type of attack", () => {
		const unit = equip(
			createSquad({
				weapons: [
					createWeapon({ name: "Knife", type: "melee" }),
					createWeapon({ name: "Rifle", used: [0], limit: ANYONE }),
				],
			}),
		);

		expect(count(unit, "Rifle")).toBe(5);
	});

	test("has models fight with one melee weapon each", () => {
		// The sergeant keeps his knife when he takes an axe for his rifle, but only fights with one of them.
		const troop = createTroop([
			{
				name: "Axe",
				type: "melee",
				profiles: [AXE],
				replaces: ["Rifle"],
				limit: SERGEANT,
			},
		]);
		const unit = equip(troop, "melee");

		expect(count(unit, "Axe")).toBe(1);
		expect(count(unit, "Knife")).toBe(4);
		expect(count(unit, "Rifle")).toBe(4);
	});

	test("has models shoot either close-quarters weapons or others", () => {
		const pistol = {
			name: "Plasma pistol",
			profiles: [{ ...PLASMA, keywords: ["PISTOL"] }],
			limit: SERGEANT,
		};

		// The sergeant would shoot with his rifle or the pistol, so he doesn't take it next to the rifle.
		expect(count(equip(createTroop([pistol])), "Plasma pistol")).toBe(0);
		// But he takes it in place of the rifle.
		const instead = equip(createTroop([{ ...pistol, replaces: ["Rifle"] }]));
		expect(count(instead, "Plasma pistol")).toBe(1);
		expect(count(instead, "Rifle")).toBe(4);
	});

	test("keeps weapons of which the options allow nobody knows how many", () => {
		const unit = equip(
			createTroop([
				{ name: "Plasma gun", profiles: [PLASMA], replaces: ["Rifle"] },
			]),
		);

		expect(count(unit, "Plasma gun")).toBe(0);
	});
});

describe("a ranked unit", () => {
	const troop = createTroop([
		{
			name: "Plasma gun",
			profiles: [PLASMA],
			replaces: ["Rifle"],
			limit: ANYONE,
		},
	]);

	test("does what it does in the fight that it's chosen for", () => {
		const battle = createBattle();
		const ranking = rankUnit(battle, troop, "Faction");
		const fight = getFight({ ...battle, attacker: ranking?.unit ?? null });
		if (!ranking || !fight) throw new Error("The unit can't attack.");
		const result = simulate(fight);

		expect(ranking.points).toBe(80);
		expect(ranking.weapons).toEqual([{ name: "Plasma gun", count: 5 }]);
		expect(ranking.destroyed).toBe(result.destroyed);
		expect(ranking.damage).toBe(result.damage.mean);
		// The target has 15 wounds, which takes this many units like it on average.
		expect(ranking.needed).toBeCloseTo((80 * 15) / result.damage.mean);
	});

	test("doesn't use the stratagem of the attacker that it replaces", () => {
		const battle = createBattle();
		const stratagem: BattleStratagem = {
			id: "stratagem",
			name: "Stratagem",
			turn: "either",
			attacks: ["ranged"],
			versions: [
				{
					cp: 1,
					abilities: [
						{
							name: "Hit harder",
							side: "attack",
							effects: [{ type: "strength", value: 4 }],
						},
					],
				},
			],
			version: 0,
		};
		const withStratagem = {
			...battle,
			stratagems: { attacker: stratagem, defender: null },
		};
		const getNumbers = (ranking: Ranking | null) =>
			ranking && {
				points: ranking.points,
				needed: ranking.needed,
				destroyed: ranking.destroyed,
			};

		expect(getNumbers(rankUnit(withStratagem, troop, "Faction"))).toEqual(
			getNumbers(rankUnit(battle, troop, "Faction")),
		);
	});

	test("has the rules of its army switched like the attacker that it replaces", () => {
		const waaagh: ArmyRule = {
			id: "waaagh",
			name: "Waaagh!",
			abilities: [
				{
					name: "Waaagh!",
					side: "attack",
					effects: [{ type: "strength", value: 4 }],
					optional: true,
				},
			],
		};
		const boyz = { ...troop, armyRules: [waaagh] };
		const switched = { waaagh: { 0: true }, other: { 0: true } };
		const battle = createBattle();
		const attacker = { ...createUnit(boyz, "Faction"), switched };
		const before = rankUnit(battle, boyz, "Faction");
		const ranking = rankUnit({ ...battle, attacker }, boyz, "Faction");

		expect(before?.unit.switched).toBeUndefined();
		expect(ranking?.unit.switched).toEqual({ waaagh: { 0: true } });
		expect(ranking?.damage).toBeGreaterThan(before?.damage ?? 0);
	});

	test("lists its rules that inflict mortal wounds with its weapons", () => {
		const spores = createSquad({
			weapons: [],
			abilities: [
				{
					name: "Floating Death",
					side: "attack",
					effects: [{ type: "mortalWounds", value: 2, dice: 1 }],
				},
			],
		});

		expect(rankUnit(createBattle(), spores, "Faction")?.weapons).toEqual([
			{ name: "Floating Death" },
		]);
	});

	test("is left out if it can't attack", () => {
		const knives = createSquad({
			weapons: [createWeapon({ name: "Knife", type: "melee" })],
		});

		expect(rankUnit(createBattle(), knives, "Faction")).toBeNull();
	});
});
