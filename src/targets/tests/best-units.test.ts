import { describe, expect, test } from "@jest/globals";
import type { Ranking } from "@/battle/ranking";
import { rebuildFight } from "@/battle/share";
import { getFight } from "@/battle/simulation";
import {
	createLeader,
	createSquad,
	createWeapon,
} from "@/battle/tests/fixtures";
import { combineUnits, createUnit } from "@/battle/unit";
import type { Unit } from "@/catalogue/types";
import { simulate } from "@/simulation/simulate";
import type { AttackType } from "@/simulation/types";
import {
	describeTarget,
	getKinds,
	getMainWeapons,
	getPhrase,
	pickVaried,
} from "../best-units";

const TODAY = "2026-01-05";

/** Five Trolls with two wounds each. They have nothing to attack with, so that they aren't among the best units. */
const TROLLS = createSquad({
	id: "trolls",
	name: "Trolls",
	faction: "Trolls",
	armies: ["Trolls"],
	points: [{ models: 5, cost: 100 }],
	models: [
		{ name: "Troll", count: 5, maxCount: 5, toughness: 6, wounds: 2, save: 4 },
	],
	weapons: [],
});

/** A weapon with this strength: 12 is good at destroying the Trolls, and 4 isn't. */
function arm(strength: number, type: AttackType = "ranged") {
	return createWeapon({
		name: type === "ranged" ? "Gun" : "Lance",
		type,
		profiles: [
			{
				attacks: "2",
				skill: 3,
				strength,
				ap: 1,
				damage: "1",
				keywords: type === "ranged" ? [] : ["LANCE"],
			},
		],
	});
}

/** Five models with a gun. */
function createShooters(
	name: string,
	army: string,
	strength: number,
	unit: Partial<Unit> = {},
): Unit {
	return createSquad({
		id: name.toLowerCase(),
		name,
		faction: army,
		armies: [army],
		points: [{ models: 5, cost: 80 }],
		weapons: [arm(strength)],
		...unit,
	});
}

function describeTrolls(...units: Unit[]) {
	return describeTarget(
		{ slug: "trolls", id: "trolls" },
		[TROLLS, ...units],
		TODAY,
	);
}

/** The names of the best units of an army, the best first. */
function getNames(
	{ units }: ReturnType<typeof describeTrolls>,
	army: string,
	type: AttackType = "ranged",
) {
	return units
		.filter((unit) => unit.army === army && unit.type === type)
		.map(({ names }) => names.join(" + "));
}

describe("the best units against a target", () => {
	test("say what the target is", () => {
		expect(describeTrolls()).toEqual({
			id: "trolls",
			name: "Trolls",
			phrase: "Trolls",
			army: "Trolls",
			points: 100,
			models: [{ name: "Troll", count: 5, toughness: 6, wounds: 2, save: 4 }],
			updated: TODAY,
			armies: [{ name: "Trolls" }],
			units: [],
		});
	});

	test("are those of every army that need the fewest points, for each type of attack", () => {
		const target = describeTrolls(
			createShooters("Good", "Elves", 8),
			createShooters("Better", "Elves", 12),
			createShooters("Fighters", "Elves", 4, {
				weapons: [arm(4), arm(8, "melee")],
			}),
			createShooters("Dwarfs", "Dwarfs", 8),
		);

		expect(target.armies).toEqual([
			{ name: "Dwarfs" },
			{ name: "Elves" },
			{ name: "Trolls" },
		]);
		expect(getNames(target, "Elves")).toEqual(["Better", "Good"]);
		expect(getNames(target, "Elves", "melee")).toEqual(["Fighters"]);
		expect(getNames(target, "Dwarfs")).toEqual(["Dwarfs"]);
		expect(getNames(target, "Dwarfs", "melee")).toEqual([]);
		const [better] = target.units.filter(({ army }) => army === "Elves");
		expect(better).toMatchObject({
			type: "ranged",
			weapons: [{ name: "Gun", count: 5 }],
			points: 80,
		});
	});

	test("don't have those that need more attacks than a battle has rounds", () => {
		const weak = createShooters("Weak", "Elves", 4);
		const target = describeTrolls(
			createShooters("Good", "Elves", 8),
			weak,
			// However cheap it is.
			{ ...weak, id: "cheap", points: [{ models: 5, cost: 5 }] },
		);

		expect(getNames(target, "Elves")).toEqual(["Good"]);
		for (const { needed, points } of target.units) {
			expect(needed).toBeLessThanOrEqual(5 * points);
		}
	});

	test("are five of each army at most", () => {
		const costs = [100, 60, 110, 80, 70, 90];
		const target = describeTrolls(
			...costs.map((cost) =>
				createShooters(`${cost}`, "Elves", 12, {
					points: [{ models: 5, cost }],
				}),
			),
		);
		expect(getNames(target, "Elves")).toEqual(["60", "70", "80", "90", "100"]);
	});

	test("attack as in a new fight, but charge before they fight", () => {
		const lancers = createShooters("Lancers", "Elves", 8, {
			weapons: [arm(8), arm(8, "melee")],
		});
		const { units } = describeTrolls(lancers);
		const datasheets = new Map(
			[TROLLS, lancers].map((unit) => [unit.id, unit]),
		);

		expect(units.map(({ type }) => type)).toEqual(["ranged", "melee"]);
		for (const { type, fight, points, needed } of units) {
			const battle = rebuildFight(fight, datasheets, new Map());
			expect(battle.attackType).toBe(type);
			expect(battle.situation.charged).toBe(type === "melee");
			// The fight that opens shows what the page says.
			const attack = getFight(battle);
			if (!attack) throw new Error("There's no fight.");
			const { damage } = simulate(attack);
			expect(needed).toBe(Math.round((points * 10) / damage.mean));
		}
		const [shooting, fighting] = units;
		expect(fighting?.needed).toBeLessThan(shooting?.needed ?? 0);
	});

	test("list a chapter with units of its own, and those that its characters lead", () => {
		const shared = { faction: "Marines", armies: ["Marines", "Chapter"] };
		const chapter = { faction: "Chapter", armies: ["Chapter", "Marines"] };
		const target = describeTrolls(
			// Both characters can lead this one.
			createShooters("Squad", "Marines", 12, shared),
			createLeader({
				...shared,
				id: "captain",
				name: "Captain",
				points: [{ models: 1, cost: 1 }],
				weapons: [arm(12)],
			}),
			createLeader({
				...chapter,
				id: "hero",
				name: "Hero",
				points: [{ models: 1, cost: 20 }],
				weapons: [arm(12)],
			}),
			createShooters("Guard", "Chapter", 8, chapter),
			createShooters("Veterans", "Marines", 8),
		);

		expect(target.armies).toEqual([
			{ name: "Chapter", partOf: "Marines" },
			{ name: "Marines" },
			{ name: "Trolls" },
		]);
		expect(getNames(target, "Chapter")).toEqual(["Squad + Hero", "Guard"]);
		expect(getNames(target, "Marines")).toEqual([
			"Squad + Captain",
			"Veterans",
		]);
	});

	test("have no Titans, which most battles have no room for", () => {
		const target = describeTrolls(
			createShooters("Warlord", "Adeptus Titanicus", 12),
		);
		expect(target.armies).toEqual([{ name: "Trolls" }]);
		expect(target.units).toEqual([]);
	});

	test("can't be found for a target that's gone", () => {
		expect(() =>
			describeTarget({ slug: "giants", id: "giants" }, [TROLLS], TODAY),
		).toThrow("giants");
	});
});

describe("units that are listed", () => {
	const squad = createSquad();
	const other = createSquad({ id: "other", name: "Other" });
	const captain = createLeader({ id: "captain", name: "Captain" });
	const hero = createLeader({
		id: "hero",
		name: "Hero",
		keywords: ["CHARACTER", "EPIC HERO"],
	});
	const rank = (...units: Unit[]) =>
		({
			unit: units
				.map((unit) => createUnit(unit))
				.reduce((unit, character) => combineUnits(unit, character)),
		}) as Ranking;
	const pick = (...rankings: Ranking[]) =>
		pickVaried(rankings).map(({ unit }) =>
			unit.parts.map(({ name }) => name).join(" + "),
		);

	test("have each datasheet once, with the character that it's best with", () => {
		expect(pick(rank(squad, captain), rank(squad), rank(squad, hero))).toEqual([
			"Squad + Captain",
		]);
	});

	test("have a character with several units, unless there's only one of them", () => {
		expect(pick(rank(squad, captain), rank(other, captain))).toEqual([
			"Squad + Captain",
			"Other + Captain",
		]);
		expect(
			pick(rank(squad, hero), rank(other, hero), rank(other, captain)),
		).toEqual(["Squad + Hero", "Other + Captain"]);
	});
});

describe("the main weapons of a unit", () => {
	test("do at least a tenth of the damage each, the one that does the most first", () => {
		const weapons = [
			{ name: "Rifle", count: 4, damage: 1 },
			{ name: "Melta gun", count: 1, damage: 8 },
			{ name: "Pistol", count: 5, damage: 0.4 },
			{ name: "Exploding", damage: 1.6 },
		];
		expect(getMainWeapons({ weapons, damage: 10 })).toEqual([
			{ name: "Melta gun", count: 1 },
			{ name: "Exploding" },
			{ name: "Rifle", count: 4 },
		]);
	});

	test("are never none, even if many share the damage", () => {
		const weapons = Array.from({ length: 12 }, (_, index) => ({
			name: `Gun ${index}`,
			count: 1,
			damage: index === 7 ? 0.9 : 0.8,
		}));
		expect(getMainWeapons({ weapons, damage: 9.7 })).toEqual([
			{ name: "Gun 7", count: 1 },
		]);
	});
});

describe("a target", () => {
	test("has a name that fits in a sentence", () => {
		expect(getPhrase("Leman Russ Battle Tank", "a")).toBe(
			"a Leman Russ Battle Tank",
		);
		expect(getPhrase("Avatar of Khaine", "the")).toBe("the Avatar of Khaine");
		expect(getPhrase("The Silent King")).toBe("the Silent King");
		expect(getPhrase("Mortarion")).toBe("Mortarion");
	});

	test("has each kind of model once, with how many there are of it", () => {
		const trooper = {
			name: "Trooper",
			count: 9,
			maxCount: 19,
			toughness: 4,
			save: 3,
			wounds: 2,
		};
		const squad = createSquad({
			models: [
				// Its leader has the same characteristics.
				{ ...trooper, name: "Sergeant", count: 1, maxCount: 1 },
				trooper,
				{ ...trooper, name: "Guard", count: 2, invulnerable: 4, wounds: 3 },
				{ ...trooper, name: "Extra", count: 0, wounds: 5 },
			],
		});
		expect(getKinds(createUnit(squad))).toEqual([
			{ name: "Trooper", count: 10, toughness: 4, save: 3, wounds: 2 },
			{
				name: "Guard",
				count: 2,
				toughness: 4,
				save: 3,
				invulnerable: 4,
				wounds: 3,
			},
		]);
	});

	test("has the characteristics that it fights with, but not what only changes them now and then", () => {
		const defence = { side: "defence" as const };
		const squad = createSquad({
			abilities: [
				{
					...defence,
					name: "Tough",
					effects: [
						{ type: "toughness", value: 1 },
						{ type: "invulnerable", value: 5 },
						{ type: "save", value: 1 },
					],
				},
				{
					...defence,
					name: "Warded",
					effects: [
						{ type: "feelNoPain", value: 4, when: { psychic: true } },
						{ type: "invulnerable", value: 3, when: { damage: 1 } },
					],
				},
				{
					...defence,
					name: "Once per battle",
					effects: [{ type: "invulnerable", value: 2 }],
					optional: true,
				},
			],
			wargear: [
				{
					name: "Shield",
					abilities: [
						{
							...defence,
							name: "Shield",
							single: true,
							effects: [{ type: "wounds", value: 1 }],
						},
					],
					limit: {
						option: 0,
						takers: { count: 1, per: 1 },
						each: 1,
						room: 1,
					},
					standard: [{ count: 1, per: 1 }],
				},
			],
		});
		expect(getKinds(createUnit(squad))).toEqual([
			{
				name: "Trooper",
				count: 5,
				toughness: 5,
				save: 2,
				invulnerable: 5,
				wounds: 3,
			},
		]);
	});

	test("has a save that only works against shooting", () => {
		const [trooper] = createSquad().models;
		if (!trooper) throw new Error("There's no model.");
		const knight = createSquad({
			models: [{ ...trooper, invulnerable: 5, invulnerableAgainst: "ranged" }],
		});
		expect(getKinds(createUnit(knight))).toMatchObject([
			{ invulnerable: 5, invulnerableAgainst: "ranged" },
		]);
	});
});
