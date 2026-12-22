import { describe, expect, it } from "@jest/globals";
import {
	createLeader,
	createSquad,
	createWeapon,
} from "@/battle/tests/fixtures";
import type { BattleUnit } from "@/battle/types";
import { getUnitName, getWeaponCount } from "@/battle/unit";
import type {
	Detachment,
	DetailsCatalogue,
	Enhancement,
} from "@/catalogue/types";
import { matchList } from "../match";
import type { ReadItem, ReadList, ReadUnit } from "../types";

const MODEL = { toughness: 4, wounds: 2, save: 3 };

const intercessors = createSquad({
	id: "intercessors",
	name: "Intercessor Squad",
	faction: "Space Marines",
	armies: ["Space Marines"],
	keywords: ["ADEPTUS ASTARTES", "INFANTRY", "BATTLELINE"],
	models: [
		{ name: "Intercessor Sergeant", count: 1, maxCount: 1, ...MODEL },
		{ name: "Intercessor", count: 4, maxCount: 9, ...MODEL },
	],
	weapons: [
		createWeapon({ name: "Bolt Rifle", used: [1, 1] }),
		createWeapon({ name: "Bolt Pistol", used: [0, 0], carried: [1, 1] }),
		createWeapon({
			name: "Plasma Pistol",
			used: [0, 0],
			replaces: ["Bolt Rifle"],
		}),
		createWeapon({ name: "Knives and Fists", type: "melee", used: [1, 1] }),
	],
});

const captain = createLeader({
	id: "captain",
	name: "Captain",
	faction: "Space Marines",
	armies: ["Space Marines"],
	keywords: ["ADEPTUS ASTARTES", "INFANTRY", "CHARACTER"],
	points: [{ models: 1, cost: 80 }],
	models: [
		{
			name: "Captain",
			count: 1,
			maxCount: 1,
			...MODEL,
			wounds: 5,
			character: true,
		},
	],
	weapons: [
		createWeapon({ name: "Bolt Pistol", used: [0], carried: [1] }),
		createWeapon({ name: "Master-crafted Bolter", used: [1] }),
		createWeapon({
			name: "Master-crafted Power Weapon",
			type: "melee",
			used: [1],
		}),
	],
	leads: ["intercessors"],
});

const rhino = createSquad({
	id: "rhino",
	name: "Chaos Rhino",
	faction: "Chaos Space Marines",
	armies: ["Chaos Space Marines", "World Eaters"],
	keywords: ["VEHICLE", "TRANSPORT"],
	models: [
		{ name: "Chaos Rhino", count: 1, maxCount: 1, ...MODEL, toughness: 9 },
	],
	weapons: [
		createWeapon({ name: "Combi-bolter" }),
		createWeapon({ name: "Armoured Tracks", type: "melee" }),
	],
});

function createEnhancement(id: string, name: string): Enhancement {
	return {
		id,
		name,
		cost: 10,
		keywords: ["ADEPTUS ASTARTES"],
		models: true,
		abilities: [
			{
				name,
				side: "attack",
				effects: [{ type: "hitRoll", value: 1 }],
				single: true,
			},
		],
	};
}

function createDetachment(
	id: string,
	name: string,
	army: string,
	enhancements: Enhancement[] = [],
): Detachment {
	return { id, name, army, abilities: [], enhancements };
}

const catalogue = {
	units: [intercessors, captain, rhino],
	detachments: [
		createDetachment("gladius", "Gladius Task Force", "Space Marines", [
			createEnhancement("armour", "Artificer Armour"),
		]),
		createDetachment("firestorm", "Firestorm Assault Force", "Space Marines", [
			createEnhancement("talisman", "Adamantine Talisman"),
		]),
		createDetachment("warband", "Berzerker Warband", "World Eaters"),
		createDetachment("other-gladius", "Gladius Task Force", "World Eaters"),
	],
};

/** A list of a few units for the army that it names, and for its detachment. */
function createList(
	units: ReadUnit[],
	about = ["Space Marines", "Gladius Task Force"],
): ReadList {
	return { about, units };
}

/** Models of a unit, each with the same weapons, once each. */
function models(name: string, count: number, ...weapons: string[]): ReadItem {
	return {
		name,
		count,
		items: weapons.map((weapon) => ({ name: weapon, count })),
	};
}

/** The squad of the lists below: a sergeant with a plasma pistol and four others with bolt rifles. */
const SQUAD: ReadUnit = {
	name: "Intercessor Squad",
	points: 80,
	size: 5,
	items: [
		models(
			"Intercessor Sergeant",
			1,
			"Bolt Pistol",
			"Plasma Pistol",
			"Knives and Fists",
		),
		models("Intercessor", 4, "Bolt Pistol", "Bolt Rifle", "Knives and Fists"),
	],
};

/** How many models of each kind a unit has, and how many it uses of each weapon. */
function describeUnit(unit: BattleUnit) {
	return {
		name: getUnitName(unit),
		army: unit.army,
		models: Object.fromEntries(
			unit.models.map(({ name, count }) => [name, count]),
		),
		weapons: Object.fromEntries(
			unit.weapons
				.map((weapon): [string, number] => [
					weapon.name,
					getWeaponCount(unit, weapon),
				])
				.filter(([, count]) => count > 0),
		),
	};
}

function matchUnit(unit: ReadUnit, about?: string[]) {
	const [imported] = matchList(createList([unit], about), catalogue).units;
	if (!imported) throw new Error("The list has no units.");

	return { ...describeUnit(imported.unit), problems: imported.problems };
}

describe("lists", () => {
	it("name their army and their detachments", () => {
		const list = matchList(
			{
				name: "Night Watch - Space Marines - Gladius Task Force",
				about: [],
				units: [SQUAD],
			},
			catalogue,
		);

		expect(list).toMatchObject({
			name: "Night Watch",
			army: "Space Marines",
			detachments: ["gladius"],
			missing: [],
		});
	});

	it("can name their army as list builders do", () => {
		const list = matchList(
			createList([SQUAD], ["Imperium - Adeptus Astartes"]),
			catalogue,
		);

		expect(list).toMatchObject({
			name: "Space Marines",
			army: "Space Marines",
		});
	});

	it("are for the army of their units if they don't say", () => {
		const list = matchList(createList([SQUAD], []), catalogue);

		expect(list).toMatchObject({ army: "Space Marines", detachments: [] });
	});

	it("say which units have no datasheet, but not the rules that cost nothing", () => {
		const list = matchList(
			createList([
				SQUAD,
				{ name: "Primaris Ancient", points: 50, items: [] },
				{ name: "Martial Reference", points: 0, items: [] },
			]),
			catalogue,
		);

		expect(list.units).toHaveLength(1);
		expect(list.missing).toEqual(["Primaris Ancient"]);
	});
});

describe("units", () => {
	it("have the models and weapons of the list", () => {
		expect(matchUnit(SQUAD)).toEqual({
			name: "Intercessor Squad",
			army: "Space Marines",
			models: { "Intercessor Sergeant": 1, Intercessor: 4 },
			weapons: { "Bolt Rifle": 4, "Plasma Pistol": 1, "Knives and Fists": 5 },
			problems: [],
		});
	});

	it("have as many models as the list has", () => {
		const unit = matchUnit({
			...SQUAD,
			size: 10,
			items: [
				models(
					"Intercessor Sergeant",
					1,
					"Bolt Pistol",
					"Bolt Rifle",
					"Knives and Fists",
				),
				models(
					"Intercessor",
					9,
					"Bolt Pistol",
					"Bolt Rifle",
					"Knives and Fists",
				),
			],
		});

		expect(unit.models).toEqual({ "Intercessor Sergeant": 1, Intercessor: 9 });
		expect(unit.weapons).toEqual({ "Bolt Rifle": 10, "Knives and Fists": 10 });
	});

	it("keep the models that they always have one of if the list doesn't name them", () => {
		const unit = matchUnit({
			...SQUAD,
			items: [
				models(
					"Intercessor",
					5,
					"Bolt Pistol",
					"Bolt Rifle",
					"Knives and Fists",
				),
			],
		});

		expect(unit.models).toEqual({ "Intercessor Sergeant": 1, Intercessor: 4 });
		expect(unit.problems).toEqual([]);
	});

	it("say when they can't have as many models as the list has", () => {
		const unit = matchUnit({
			...SQUAD,
			size: 12,
			items: [models("Intercessor", 12, "Bolt Rifle")],
		});

		expect(unit.models).toEqual({ "Intercessor Sergeant": 1, Intercessor: 9 });
		expect(unit.problems).toEqual([
			{ type: "models", name: "Intercessor Squad", wanted: 12, count: 10 },
			{ type: "count", name: "Bolt Rifle", wanted: 12, count: 10 },
		]);
	});

	it("have none of the weapons that the list leaves out", () => {
		const unit = matchUnit({
			...SQUAD,
			items: [models("Intercessor", 5, "Bolt Rifle")],
		});

		expect(unit.weapons).toEqual({ "Bolt Rifle": 5 });
	});

	it("keep their weapons if the list has a name that isn't known", () => {
		const unit = matchUnit({
			...SQUAD,
			items: [models("Intercessor", 5, "Bolt Rifle", "Bolt Carbine")],
		});

		expect(unit.weapons).toEqual({ "Bolt Rifle": 5, "Knives and Fists": 5 });
		expect(unit.problems).toEqual([{ type: "unknown", name: "Bolt Carbine" }]);
	});

	it("say when they can't have as many of a weapon as the list has", () => {
		const unit = matchUnit({
			...SQUAD,
			items: [
				models("Intercessor", 5, "Knives and Fists"),
				{ name: "Plasma Pistol", count: 7 },
			],
		});

		expect(unit.weapons).toEqual({ "Plasma Pistol": 5, "Knives and Fists": 5 });
		expect(unit.problems).toEqual([
			{ type: "count", name: "Plasma Pistol", wanted: 7, count: 5 },
		]);
	});

	it("can be named without filler words, in the plural or after their army", () => {
		expect(matchUnit({ ...SQUAD, name: "Intercessors" }).name).toBe(
			"Intercessor Squad",
		);
		expect(matchUnit({ ...SQUAD, name: "The Intercessor Squad" }).name).toBe(
			"Intercessor Squad",
		);
		expect(
			matchUnit({ name: "World Eaters Rhino", items: [] }, [
				"World Eaters",
				"Berzerker Warband",
			]),
		).toMatchObject({ name: "Chaos Rhino", army: "World Eaters" });
	});

	it("have weapons that the list names with words of the unit's own", () => {
		const unit = matchUnit({
			...SQUAD,
			items: [
				models(
					"Intercessor",
					5,
					"Astartes Bolt Rifle",
					"Intercessor Knives and Fists",
				),
			],
		});

		expect(unit.weapons).toEqual({ "Bolt Rifle": 5, "Knives and Fists": 5 });
		expect(unit.problems).toEqual([]);
	});

	it("don't take other words in front of a weapon for the unit's own", () => {
		const unit = matchUnit({
			...SQUAD,
			items: [models("Intercessor", 5, "Heavy Bolt Rifle")],
		});

		expect(unit.problems).toEqual([
			{ type: "unknown", name: "Heavy Bolt Rifle" },
		]);
	});

	it("leave out what changes no fight", () => {
		const details: DetailsCatalogue = {
			updated: "2026-12-22",
			units: {
				intercessors: {
					abilities: [{ name: "Auspex Scanner", kind: "wargear" }],
					factionKeywords: ["ADEPTUS ASTARTES"],
				},
			},
		};
		const list = matchList(
			createList([
				{
					...SQUAD,
					items: [
						{ name: "Warlord", count: 1 },
						{ name: "Auspex Scanner", count: 1 },
						...SQUAD.items,
					],
				},
			]),
			catalogue,
			details,
		);

		expect(list.units[0]?.problems).toEqual([]);
	});
});

describe("enhancements", () => {
	it("are given to the characters of the list", () => {
		const list = matchList(
			createList([
				{
					name: "Captain",
					points: 90,
					items: [],
					enhancement: "Artificer Armour",
				},
			]),
			catalogue,
		);

		expect(list.units[0]?.unit.enhancement?.name).toBe("Artificer Armour");
	});

	it("tell which detachments a list has if it doesn't say", () => {
		const list = matchList(
			createList([
				{ name: "Captain", items: [{ name: "Adamantine Talisman", count: 1 }] },
			]),
			catalogue,
		);

		expect(list.detachments).toEqual(["gladius", "firestorm"]);
		expect(list.units[0]?.unit.enhancement?.name).toBe("Adamantine Talisman");
		expect(list.units[0]?.problems).toEqual([]);
	});

	it("can be among the abilities of a unit", () => {
		const list = matchList(
			createList([
				{
					name: "Captain",
					items: [],
					abilities: ["Rites of Battle", "Artificer Armour"],
				},
			]),
			catalogue,
		);

		expect(list.units[0]?.unit.enhancement?.name).toBe("Artificer Armour");
	});
});

describe("characters", () => {
	it("join the units that the list attaches them to", () => {
		const list = matchList(
			createList([
				{
					name: "Captain",
					group: 1,
					items: [{ name: "Master-crafted Bolter", count: 1 }],
				},
				{ ...SQUAD, group: 1 },
				SQUAD,
			]),
			catalogue,
		);

		expect(list.units.map(({ unit }) => getUnitName(unit))).toEqual([
			"Intercessor Squad + Captain",
			"Intercessor Squad",
		]);
	});

	it("stay on their own if the list doesn't attach them", () => {
		const list = matchList(
			createList([{ name: "Captain", items: [] }, SQUAD]),
			catalogue,
		);

		expect(list.units.map(({ unit }) => getUnitName(unit))).toEqual([
			"Captain",
			"Intercessor Squad",
		]);
	});
});
