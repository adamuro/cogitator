import {
	createLeader,
	createSquad,
	createWeapon,
} from "@/battle/tests/fixtures";
import type { Detachment, Enhancement } from "@/catalogue/types";
import type { ReadItem, ReadList, ReadUnit } from "../types";

const MODEL = { toughness: 4, wounds: 2, save: 3 };

export const intercessors = createSquad({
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

/** What the lists of the tests are for. */
export const catalogue = {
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
export function createList(
	units: ReadUnit[],
	about = ["Space Marines", "Gladius Task Force"],
): ReadList {
	return { about, units };
}

/** Models of a unit, each with the same weapons, once each. */
export function models(
	name: string,
	count: number,
	...weapons: string[]
): ReadItem {
	return {
		name,
		count,
		items: weapons.map((weapon) => ({ name: weapon, count })),
	};
}

/** The squad of the lists below: a sergeant with a plasma pistol and four others with bolt rifles. */
export const SQUAD: ReadUnit = {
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
