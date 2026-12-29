import { describe, expect, test } from "@jest/globals";
import type {
	Ability,
	ArmyRule,
	Unit,
	Wargear,
	Weapon,
} from "@/catalogue/types";
import { simulate } from "@/simulation/simulate";
import type { AttackType } from "@/simulation/types";
import { switchRule } from "../detachments";
import {
	findLoadout,
	getAttackingArmy,
	getCandidates,
	getListBattle,
	getListCandidates,
	getRankedArmies,
	getRankedBattle,
	getSavedAttacks,
	groupListed,
	type Ranking,
	rankCandidate,
	rankListCandidate,
	rankSavedAttack,
	sortRankings,
} from "../ranking";
import { addSavedFight, type SavedFight } from "../saved";
import { describeFight } from "../share";
import { EMPTY_BATTLE, getSide } from "../sides";
import { getFight, NO_SITUATION } from "../simulation";
import type {
	Battle,
	BattleDetachment,
	BattleStratagem,
	BattleUnit,
} from "../types";
import {
	combineUnits,
	createCustomUnit,
	createUnit,
	getWeaponCount,
	setWeaponCount,
} from "../unit";
import { getWargearCount } from "../wargear";
import { createLeader, createSquad, createWeapon, getWeapon } from "./fixtures";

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
			getCandidates([squad, knight, leader, ally], "Faction").map(
				({ unit }) => unit.id,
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
			getCandidates(units, army).map(({ unit }) => unit.id);

		expect(getIds("Black Templars")).toEqual(["marine", "templar"]);
		expect(getIds("Space Marines")).toEqual(["marine", "librarian"]);
	});
});

describe("the characters of ranked units", () => {
	test("are those of the same army that can join them", () => {
		const squad = createSquad();
		const tank = createSquad({ id: "tank" });
		const leader = createLeader();
		const other = createLeader({ id: "other", leads: ["tank"] });
		const stranger = createLeader({ id: "stranger", armies: ["Other"] });
		const candidates = getCandidates(
			[squad, tank, leader, other, stranger],
			"Faction",
		);

		expect(candidates).toEqual([
			{ unit: squad, characters: [leader] },
			{ unit: tank, characters: [other] },
		]);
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
	const getNames = (rankings: Ranking[]) =>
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

		expect(getNames([harmless, rank("Cheap", 200)])).toEqual(["Cheap"]);
	});
});

/** Ranks a unit on its own. */
function rankUnit(battle: Battle, unit: Unit): Ranking | undefined {
	return rankCandidate(battle, { unit, characters: [] }, "Faction")[0];
}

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

	test("has wargear that adds damage, unless that only works once per battle", () => {
		const createWargear = (
			option: number,
			name: string,
			ability: Partial<Ability> = {},
		): Wargear => ({
			name,
			abilities: [
				{
					name,
					side: "attack",
					effects: [{ type: "attacks", value: 1 }],
					...ability,
				},
			],
			limit: { option, takers: { count: 1, per: 5 }, each: 1, room: 1 },
		});
		const unit = equip(
			createSquad({
				wargear: [
					createWargear(0, "Targeter"),
					createWargear(1, "Token", { optional: true }),
				],
			}),
		);

		expect(
			unit.wargear?.map((item) => [item.name, getWargearCount(unit, item)]),
		).toEqual([
			["Targeter", 1],
			["Token", 0],
		]);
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
		const ranking = rankUnit(battle, troop);
		const fight = getFight({ ...battle, attacker: ranking?.unit ?? null });
		if (!ranking || !fight) throw new Error("The unit can't attack.");
		const result = simulate(fight);

		expect(ranking.points).toBe(80);
		expect(ranking.weapons).toMatchObject([{ name: "Plasma gun", count: 5 }]);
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
		const getNumbers = (ranking?: Ranking) =>
			ranking && {
				points: ranking.points,
				needed: ranking.needed,
				destroyed: ranking.destroyed,
			};

		expect(getNumbers(rankUnit(withStratagem, troop))).toEqual(
			getNumbers(rankUnit(battle, troop)),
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
		const before = rankUnit(battle, boyz);
		const ranking = rankUnit({ ...battle, attacker }, boyz);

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

		expect(rankUnit(createBattle(), spores)?.weapons).toMatchObject([
			{ name: "Floating Death" },
		]);
	});

	test("says how much of the damage each of them does", () => {
		const unit = createTroop([
			{
				name: "Plasma gun",
				profiles: [PLASMA],
				replaces: ["Rifle"],
				limit: SERGEANT,
			},
		]);
		const ranking = rankUnit(createBattle(), {
			...unit,
			abilities: [
				{
					name: "Exploding",
					side: "attack",
					effects: [{ type: "mortalWounds", value: 2, dice: 1 }],
				},
			],
		});

		expect(ranking?.weapons).toMatchObject([
			{ name: "Exploding" },
			{ name: "Rifle", count: 4 },
			{ name: "Plasma gun", count: 1 },
		]);
		const damages = ranking?.weapons.map(({ damage }) => damage) ?? [];
		for (const damage of damages) expect(damage).toBeGreaterThan(0);
		expect(damages.reduce((sum, damage) => sum + damage, 0)).toBeCloseTo(
			ranking?.damage ?? 0,
		);
	});

	test("is left out if it can't attack", () => {
		const knives = createSquad({
			weapons: [createWeapon({ name: "Knife", type: "melee" })],
		});

		expect(rankUnit(createBattle(), knives)).toBeUndefined();
	});
});

/** A character with it makes the attacks of the unit stronger. */
const STRENGTH: Unit["abilities"][number] = {
	name: "Guide",
	side: "attack",
	leading: true,
	effects: [{ type: "strength", value: 4 }],
};

/** A character with a sword, whose attacks and price can be changed. */
function createHero(
	name: string,
	cost: number,
	attacks: string,
	unit: Partial<Unit> = {},
): Unit {
	return createLeader({
		id: name,
		name,
		points: [{ models: 1, cost }],
		weapons: [
			createWeapon({
				name: "Sword",
				type: "melee",
				profiles: [{ ...AXE, attacks }],
			}),
		],
		...unit,
	});
}

/** The names of the datasheets of each ranked unit. */
function getNames(rankings: { unit: BattleUnit }[]): string[] {
	return rankings.map(({ unit }) =>
		unit.parts.map(({ name }) => name).join(" + "),
	);
}

describe("a unit that characters can join", () => {
	const troop = createTroop([]);
	const rankWith = (characters: Unit[], unit = troop, battle?: Battle) =>
		rankCandidate(
			battle ?? createBattle("melee"),
			{ unit, characters },
			"Faction",
		);

	test("is ranked on its own and with the one that needs the fewest points", () => {
		const weak = createHero("Weak", 50, "1");
		const good = createHero("Good", 50, "6");
		const dear = createHero("Dear", 500, "8");
		const rankings = rankWith([weak, dear, good]);

		expect(getNames(rankings)).toEqual(["Squad", "Squad + Good"]);
		const [alone, led] = rankings;
		expect(led?.points).toBe(130);
		expect(led?.needed).toBeLessThan(alone?.needed ?? 0);
		expect(led?.weapons).toMatchObject([
			{ name: "Knife", count: 5 },
			{ name: "Sword", count: 1 },
		]);
	});

	test("is ranked with the best of the others too if the best one has a name", () => {
		const named = { keywords: ["CHARACTER", "EPIC HERO"] };
		const hero = createHero("Hero", 50, "9", named);
		const captain = createHero("Captain", 50, "6");
		const sergeant = createHero("Sergeant", 50, "1");
		const weakling = createHero("Weakling", 50, "1", named);

		expect(getNames(rankWith([sergeant, captain, hero]))).toEqual([
			"Squad",
			"Squad + Hero",
			"Squad + Captain",
		]);
		expect(getNames(rankWith([weakling, captain]))).toEqual([
			"Squad",
			"Squad + Captain",
		]);
		expect(getNames(rankWith([hero]))).toEqual(["Squad", "Squad + Hero"]);
	});

	test("gets the best weapons for the character too, before the best one is chosen", () => {
		const hero = createHero("Hero", 50, "1");
		const captain = createHero("Captain", 50, "3");
		const axe = createWeapon({
			name: "Axe",
			type: "melee",
			profiles: [{ ...AXE, attacks: "6" }],
			used: [0],
			replaces: ["Sword"],
			limit: { offered: [{ count: 1 }] },
		});
		const armed = { ...hero, weapons: [...hero.weapons, axe] };
		const unit = rankWith([captain, armed])[1]?.unit;

		expect(unit && count(unit, "Axe")).toBe(1);
		expect(unit && count(unit, "Sword")).toBe(0);
	});

	test("gets the weapons that are the best ones with the character", () => {
		const weapon: Partial<Weapon> = {
			type: "melee",
			replaces: ["Knife"],
			limit: ANYONE,
		};
		const strong = { ...AXE, attacks: "2", strength: 8, damage: "1" };
		const fast = { ...AXE, attacks: "3", strength: 4, damage: "1" };
		const unit = createTroop([
			{ ...weapon, name: "Maul", profiles: [strong] },
			{ ...weapon, name: "Claws", profiles: [fast] },
		]);
		const guide = createHero("Guide", 10, "1", { abilities: [STRENGTH] });
		const [alone, led] = rankWith([guide], unit);

		expect(alone?.weapons).toMatchObject([{ name: "Maul", count: 5 }]);
		expect(led?.weapons).toMatchObject([
			{ name: "Claws", count: 5 },
			{ name: "Sword", count: 1 },
		]);
	});

	test("gets what the character does for it", () => {
		const leading = createHero("Guide", 10, "1", { abilities: [STRENGTH] });
		const plain = createHero("Plain", 10, "1");

		expect(getNames(rankWith([plain, leading]))).toEqual([
			"Squad",
			"Squad + Guide",
		]);
	});

	test("is only ranked with them if it can't attack without", () => {
		const unarmed = createSquad({ weapons: [] });

		expect(getNames(rankWith([createHero("Hero", 50, "6")], unarmed))).toEqual([
			"Squad + Hero",
		]);
	});

	test("does what it does in the fight that it's chosen for", () => {
		const battle = createBattle("melee");
		const ranking = rankWith([createHero("Hero", 50, "6")])[1];
		const fight = getFight({ ...battle, attacker: ranking?.unit ?? null });

		expect(fight && simulate(fight).damage.mean).toBe(ranking?.damage);
	});
});

describe("the units of a list", () => {
	/** The sergeant could take a plasma gun, which would do more to the target than a rifle. */
	const troop = createTroop([
		{
			name: "Plasma",
			profiles: [PLASMA],
			replaces: ["Rifle"],
			limit: SERGEANT,
		},
	]);
	const good = createHero("Good", 50, "6");
	const weak = createHero("Weak", 50, "1");
	const loner = createHero("Loner", 50, "6", { leads: ["other"] });
	const units = [troop, good, weak, loner];
	const squad = createUnit(troop, "Faction");
	const hero = createUnit(good, "Faction");
	const weakling = createUnit(weak, "Faction");
	const describeCandidates = (listed: BattleUnit[]) =>
		getListCandidates(listed, units).map(({ unit, characters }) => [
			...getNames([{ unit }]),
			getNames(characters.map((character) => ({ unit: character }))),
		]);

	test("are each ranked once, characters on their own too, and with the units that they can join", () => {
		const lone = createUnit(loner, "Faction");

		expect(describeCandidates([squad, squad, hero, lone])).toEqual([
			["Squad", ["Good"]],
			["Good", []],
			["Loner", []],
		]);
	});

	test("are counted if they're set up the same", () => {
		const other = setWeaponCount(squad, getWeapon(squad, "Plasma"), 1);
		const copy = structuredClone(squad);

		expect(groupListed([squad, hero, other, copy])).toEqual([
			{ unit: squad, count: 2 },
			{ unit: hero, count: 1 },
			{ unit: other, count: 1 },
		]);
		expect(
			getListCandidates([squad, hero, other, copy], units).map(
				({ count }) => count,
			),
		).toEqual([2, 1, 1]);
	});

	test("keep the characters that the list attaches to them", () => {
		const led = combineUnits(squad, hero);

		expect(describeCandidates([led, weakling])).toEqual([
			["Squad + Good", []],
			["Weak", []],
		]);
	});

	test("attack with the weapons that the list gives them", () => {
		const [ranking] = rankListCandidate(createBattle(), {
			unit: squad,
			characters: [],
		});

		expect(count(equip(troop), "Plasma")).toBe(1);
		expect(ranking?.unit).toEqual(squad);
		expect(ranking?.weapons).toMatchObject([{ name: "Rifle", count: 5 }]);
	});

	test("are ranked on their own and with the character that needs the fewest points", () => {
		const rankings = rankListCandidate(createBattle("melee"), {
			unit: squad,
			characters: [weakling, hero],
		});

		expect(getNames(rankings)).toEqual(["Squad", "Squad + Good"]);
		const [alone, led] = rankings;
		expect(led?.points).toBe(130);
		expect(led?.needed).toBeLessThan(alone?.needed ?? 0);
	});

	test("fight with the detachments of the list, which keep the rules that the player switched", () => {
		const doctrines: BattleDetachment = {
			id: "doctrines",
			name: "Doctrines",
			army: "Faction",
			abilities: [
				{
					name: "Doctrine",
					side: "attack",
					optional: true,
					effects: [{ type: "hitRoll", value: 1 }],
				},
			],
			enhancements: [],
		};
		const other = { ...doctrines, id: "other", name: "Other" };
		const gone = { ...doctrines, id: "gone", name: "Gone" };
		const switched = switchRule(doctrines, 0, true);
		const battle: Battle = {
			...createBattle(),
			attacker: squad,
			detachments: { attacker: [switched, gone], defender: [] },
			others: [createBattle()],
		};

		expect(getListBattle(battle, [doctrines, other], "melee")).toEqual({
			...createBattle("melee"),
			attacker: squad,
			detachments: { attacker: [switched, other], defender: [] },
		});
	});
});

describe("the saved attackers of an army", () => {
	const troop = createTroop([
		{
			name: "Plasma",
			profiles: [PLASMA],
			replaces: ["Rifle"],
			limit: ANYONE,
		},
	]);
	const marine: Unit = {
		...troop,
		id: "marine",
		faction: "Space Marines",
		armies: ["Space Marines", "Black Templars", "Blood Angels"],
		abilities: [
			{
				name: "Aim",
				side: "attack",
				effects: [{ type: "hitRoll", value: 1 }],
			},
		],
	};
	/** No chapter below can have it, unlike the marines. */
	const captain = createSquad({
		id: "captain",
		faction: "Space Marines",
		armies: ["Space Marines"],
	});
	const templar = createSquad({
		id: "templar",
		faction: "Black Templars",
		armies: ["Space Marines", "Black Templars"],
	});
	const angel = createSquad({
		id: "angel",
		faction: "Blood Angels",
		armies: ["Space Marines", "Blood Angels"],
	});
	const knight = createSquad({
		id: "knight",
		faction: "Knights",
		armies: ["Knights"],
		allyIn: ["Space Marines"],
	});
	const units = new Map(
		[marine, captain, templar, angel, knight].map((unit) => [unit.id, unit]),
	);
	/** Every army has a detachment of its own, whose rule starts switched off. */
	const detachments = new Map(
		["Space Marines", "Black Templars", "Blood Angels", "Knights"].map(
			(army): [string, BattleDetachment] => [
				army,
				{
					id: army,
					name: `${army} detachment`,
					army,
					abilities: [
						{
							name: "Oath",
							side: "attack",
							optional: true,
							effects: [{ type: "woundRoll", value: 1 }],
						},
					],
					enhancements: [],
				},
			],
		),
	);
	const stratagem: BattleStratagem = {
		id: "stratagem",
		name: "Hit harder",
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
	const stratagems = new Map([[stratagem.id, stratagem]]);

	const save = (attack: Partial<Battle>, name = "Saved"): SavedFight => {
		const side = getSide({ ...EMPTY_BATTLE, ...attack }, "attacker");
		const [saved] = addSavedFight(
			[],
			name,
			describeFight(side, units, stratagems, detachments),
		);
		if (!saved) throw new Error("Nothing was saved.");
		return saved;
	};
	const organise = (...armies: string[]): Battle["detachments"] => ({
		attacker: armies.flatMap((army) => detachments.get(army) ?? []),
		defender: [],
	});
	const findAttacks = (
		saved: SavedFight[],
		army: string,
		battle = createBattle(),
	) => getSavedAttacks(saved, battle, army, units, stratagems, detachments);
	const findNames = (saved: SavedFight[], army: string) =>
		findAttacks(saved, army).map(({ saved: { name } }) => name);

	test("are those that it can have, also if they were saved for a chapter or the army that it belongs to", () => {
		const saved = [
			save({ attacker: createUnit(marine, "Space Marines") }, "Marines"),
			save({ attacker: createUnit(captain, "Space Marines") }, "Captain"),
			save(
				{
					attacker: createUnit(marine, "Black Templars"),
					detachments: organise("Space Marines"),
				},
				"Marines of the Templars",
			),
			save(
				{
					attacker: createUnit(marine, "Black Templars"),
					detachments: organise("Black Templars"),
				},
				"Marines in a detachment of the Templars",
			),
			save({ attacker: createUnit(templar, "Black Templars") }, "Templars"),
			save({ attacker: createUnit(angel, "Blood Angels") }, "Angels"),
			save({ attacker: createUnit(knight, "Knights") }, "Knight"),
		];

		expect(findNames(saved, "Black Templars")).toEqual([
			"Marines",
			"Marines of the Templars",
			"Marines in a detachment of the Templars",
			"Templars",
		]);
		expect(findNames(saved, "Space Marines")).toEqual([
			"Marines",
			"Captain",
			"Marines of the Templars",
		]);
		expect(findNames(saved, "Blood Angels")).toEqual(["Marines", "Angels"]);
		expect(findNames(saved, "Knights")).toEqual(["Knight"]);
	});

	test("can be allies that were saved in its detachments", () => {
		const ally = save({
			attacker: createUnit(knight, "Knights"),
			detachments: organise("Space Marines"),
		});

		expect(findNames([ally], "Space Marines")).toEqual(["Saved"]);
		expect(findNames([ally], "Knights")).toEqual([]);
	});

	test("are of the army whose detachments they can still be in", () => {
		// The detachment of the Templars doesn't take the knight, so the app leaves it out.
		const saved = save({
			attacker: createUnit(knight, "Knights"),
			detachments: organise("Black Templars"),
		});

		expect(findNames([saved], "Black Templars")).toEqual([]);
		expect(findNames([saved], "Knights")).toEqual(["Saved"]);
	});

	test("leave out custom units, and those whose datasheets are gone", () => {
		const marines = save({ attacker: createUnit(marine, "Space Marines") });
		const custom = save({ attacker: createCustomUnit("Custom") }, "Custom");
		const gone: SavedFight = {
			...marines,
			name: "Gone",
			fight: { ...marines.fight, u: [["gone"], null] },
		};

		expect(findNames([custom, gone, marines], "Space Marines")).toEqual([
			"Saved",
		]);
	});

	test("attack the way that they were saved, in the chosen type of attack", () => {
		const unit = createUnit(marine, "Space Marines");
		const armed = setWeaponCount(unit, getWeapon(unit, "Plasma"), 3);
		const attacker: BattleUnit = {
			...armed,
			weapons: armed.weapons.map((weapon) => ({
				...weapon,
				effects: [{ type: "damage", value: 1 }],
			})),
			abilities: armed.abilities.map((ability) => ({
				...ability,
				active: false,
			})),
		};
		const [marines] = [...detachments.values()];
		const attack: Partial<Battle> = {
			attacker,
			attackType: "melee",
			situation: { ...NO_SITUATION, charged: true, halfRange: true },
			stratagems: { attacker: stratagem, defender: null },
			detachments: {
				attacker: marines ? [switchRule(marines, 0, true)] : [],
				defender: [],
			},
		};
		// What the defender's side says stays, and what this attacker says doesn't matter.
		const battle: Battle = {
			...createBattle("ranged"),
			attacker: createUnit(templar),
			situation: { ...NO_SITUATION, cover: true, stationary: true },
		};
		const [found] = findAttacks([save(attack)], "Space Marines", battle);

		expect(found?.attack).toEqual({
			...battle,
			...attack,
			attackType: "ranged",
			situation: {
				...NO_SITUATION,
				charged: true,
				halfRange: true,
				cover: true,
			},
		});
	});

	test("are ranked by the fight that they open, with their stratagem", () => {
		const attacker = createUnit(marine, "Space Marines");
		const attack: Battle = { ...createBattle(), attacker };
		const boosted: Battle = {
			...attack,
			stratagems: { attacker: stratagem, defender: null },
		};
		const [plain] = rankSavedAttack(attack, "plain");
		const [ranking] = rankSavedAttack(boosted, "boosted");
		const fight = getFight(boosted);
		const result = fight && simulate(fight);

		expect(plain?.weapons).toMatchObject([{ name: "Rifle", count: 5 }]);
		expect(ranking?.saved).toBe("boosted");
		expect(ranking?.unit).toEqual(attacker);
		expect(ranking?.weapons).toMatchObject([
			{ name: "Rifle", count: 5 },
			// What it adds is part of what the rifles do.
			{ name: "Hit harder", damage: 0 },
		]);
		expect(ranking?.damage).toBe(result?.damage.mean);
		expect(ranking?.destroyed).toBe(result?.destroyed);
		expect(ranking?.damage).toBeGreaterThan(plain?.damage ?? 0);
	});

	test("don't name a stratagem that does nothing for the type of attack", () => {
		const [ranking] = rankSavedAttack(
			{
				...createBattle("melee"),
				attacker: createUnit(marine, "Space Marines"),
				stratagems: { attacker: stratagem, defender: null },
			},
			"saved",
		);

		expect(ranking?.weapons).toMatchObject([{ name: "Knife", count: 5 }]);
	});

	test("are left out if they can't attack", () => {
		const unarmed = createUnit(createSquad({ weapons: [] }));

		expect(
			rankSavedAttack({ ...createBattle(), attacker: unarmed }, "saved"),
		).toEqual([]);
	});
});
