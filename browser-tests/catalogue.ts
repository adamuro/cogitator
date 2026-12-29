import { EXAMPLE_IDS } from "@/battle/example";
import {
	createLeader,
	createSquad,
	createWeapon,
} from "@/battle/tests/fixtures";
import type {
	Catalogue,
	DetailsCatalogue,
	Unit,
	Weapon,
} from "@/catalogue/types";
import type { AttackType, WeaponProfile } from "@/simulation/types";

const UPDATED = "2026-01-05";

const MARINES = { faction: "Space Marines", armies: ["Space Marines"] };
const ORKS = { faction: "Orks", armies: ["Orks"] };
const WORLD_EATERS = { faction: "World Eaters", armies: ["World Eaters"] };

/** A weapon that every model of a unit has. */
function arm(
	name: string,
	type: AttackType,
	profile: Partial<WeaponProfile>,
	weapon: Partial<Weapon> = {},
): Weapon {
	return createWeapon({
		name,
		type,
		profiles: [
			{
				attacks: "2",
				skill: 3,
				strength: 4,
				ap: 0,
				damage: "1",
				keywords: [],
				...profile,
			},
		],
		...weapon,
	});
}

const INTERCESSORS = createSquad({
	...MARINES,
	id: "intercessors",
	name: "Intercessor Squad",
	keywords: ["INFANTRY", "BATTLELINE", "INTERCESSOR SQUAD"],
	points: [
		{ models: 5, cost: 80 },
		{ models: 10, cost: 160 },
	],
	models: [
		{
			name: "Intercessor",
			count: 5,
			maxCount: 10,
			toughness: 4,
			wounds: 2,
			save: 3,
			movement: '6"',
			leadership: "6+",
			objectiveControl: "2",
		},
	],
	weapons: [
		arm("Bolt rifle", "ranged", { ap: 1, keywords: ["ASSAULT", "HEAVY"] }),
		arm("Close combat weapon", "melee", { attacks: "3" }),
	],
});

const HELLBLASTERS = createSquad({
	...MARINES,
	id: EXAMPLE_IDS.attacker,
	name: "Hellblaster Squad",
	keywords: ["INFANTRY", "HELLBLASTER SQUAD"],
	points: [
		{ models: 5, cost: 110 },
		{ models: 10, cost: 220 },
	],
	models: [
		{
			name: "Hellblaster",
			count: 5,
			maxCount: 10,
			toughness: 4,
			wounds: 2,
			save: 3,
		},
	],
	weapons: [
		arm(
			"Plasma incinerator",
			"ranged",
			{},
			{
				profiles: [
					{
						name: "Standard",
						attacks: "2",
						skill: 3,
						strength: 7,
						ap: 2,
						damage: "1",
						keywords: ["HEAVY"],
					},
					{
						name: "Supercharge",
						attacks: "2",
						skill: 3,
						strength: 8,
						ap: 3,
						damage: "2",
						keywords: ["HEAVY", "HAZARDOUS"],
					},
				],
			},
		),
		arm("Close combat weapon", "melee", {}),
	],
	stratagems: ["storm-of-fire"],
	uncounted: [
		{ name: "Spare Cells", side: "attack", attack: "ranged" },
		{ name: "Marked Target", side: "attack", forOthers: true },
	],
});

const CAPTAIN = createLeader({
	...MARINES,
	id: "captain",
	name: "Captain",
	keywords: ["INFANTRY", "CHARACTER", "CAPTAIN"],
	points: [{ models: 1, cost: 80 }],
	weapons: [
		arm("Master-crafted bolter", "ranged", { skill: 2, ap: 1, damage: "2" }),
		arm("Master-crafted power weapon", "melee", {
			attacks: "6",
			skill: 2,
			strength: 5,
			ap: 2,
			damage: "2",
		}),
	],
	leads: [INTERCESSORS.id, HELLBLASTERS.id],
});

const REDEMPTOR = createSquad({
	...MARINES,
	id: "redemptor",
	name: "Redemptor Dreadnought",
	keywords: ["VEHICLE", "WALKER", "REDEMPTOR DREADNOUGHT"],
	points: [{ models: 1, cost: 195 }],
	models: [
		{
			name: "Redemptor Dreadnought",
			count: 1,
			maxCount: 1,
			toughness: 10,
			wounds: 12,
			save: 2,
		},
	],
	weapons: [
		arm("Macro plasma incinerator", "ranged", {
			attacks: "D6+1",
			strength: 8,
			ap: 3,
			damage: "2",
			keywords: ["BLAST"],
		}),
		arm("Onslaught gatling cannon", "ranged", { attacks: "8", strength: 5 }),
		arm("Redemptor fist", "melee", {
			attacks: "5",
			strength: 12,
			ap: 2,
			damage: "3",
		}),
	],
});

const BOYZ = createSquad({
	...ORKS,
	id: "boyz",
	name: "Boyz",
	keywords: ["INFANTRY", "BATTLELINE", "BOYZ"],
	points: [
		{ models: 10, cost: 80 },
		{ models: 20, cost: 160 },
	],
	models: [
		{
			name: "Boy",
			count: 10,
			maxCount: 20,
			toughness: 5,
			wounds: 1,
			save: 5,
		},
	],
	weapons: [
		arm("Slugga", "ranged", {
			attacks: "1",
			skill: 5,
			keywords: ["PISTOL"],
		}),
		arm("Choppa", "melee", { attacks: "3", ap: 1 }),
	],
});

const NOBZ = createSquad({
	...ORKS,
	id: "nobz",
	name: "Nobz",
	keywords: ["INFANTRY", "NOBZ"],
	points: [
		{ models: 5, cost: 105 },
		{ models: 10, cost: 210 },
	],
	models: [
		{ name: "Nob", count: 5, maxCount: 10, toughness: 5, wounds: 2, save: 4 },
	],
	weapons: [
		arm("Kombi-weapon", "ranged", { attacks: "1", skill: 5 }),
		arm("Big choppa", "melee", {
			attacks: "3",
			strength: 7,
			ap: 1,
			damage: "2",
		}),
	],
	wargear: [
		{
			name: "Lucky Charm",
			abilities: [
				{
					name: "Lucky Charm",
					side: "attack",
					effects: [{ type: "changeToSix", value: 1, rolls: ["hit", "wound"] }],
					single: true,
					optional: true,
				},
			],
			pooled: true,
			limit: { option: 0, takers: { count: 1, per: 5 }, each: 1, room: 1 },
		},
	],
});

const WARBOSS = createLeader({
	...ORKS,
	id: "warboss",
	name: "Warboss",
	keywords: ["INFANTRY", "CHARACTER", "WARBOSS"],
	points: [{ models: 1, cost: 65 }],
	weapons: [
		arm("Power klaw", "melee", {
			attacks: "4",
			skill: 2,
			strength: 10,
			ap: 2,
			damage: "2",
		}),
	],
	leads: [BOYZ.id, NOBZ.id],
});

const BIG_MEK = createLeader({
	...ORKS,
	id: "big-mek",
	name: "Big Mek with Shokk Attack Gun",
	keywords: ["INFANTRY", "CHARACTER", "BIG MEK"],
	points: [{ models: 1, cost: 75 }],
	weapons: [
		arm("Shokk attack gun", "ranged", {
			attacks: "D6+1",
			skill: 5,
			strength: 9,
			ap: 4,
			damage: "D6",
			keywords: ["BLAST", "HAZARDOUS"],
		}),
	],
	leads: [BOYZ.id],
});

const DEFF_DREAD = createSquad({
	...ORKS,
	id: "deff-dread",
	name: "Deff Dread",
	keywords: ["VEHICLE", "WALKER", "DEFF DREAD"],
	points: [{ models: 1, cost: 120 }],
	models: [
		{
			name: "Deff Dread",
			count: 1,
			maxCount: 1,
			toughness: 9,
			wounds: 8,
			save: 2,
		},
	],
	weapons: [
		arm("Big shoota", "ranged", { attacks: "3", skill: 5, strength: 5 }),
		arm("Dread klaw", "melee", {
			attacks: "4",
			strength: 12,
			ap: 3,
			damage: "3",
		}),
	],
});

const BERZERKERS = createSquad({
	...WORLD_EATERS,
	id: EXAMPLE_IDS.defender,
	name: "Khorne Berzerkers",
	keywords: ["INFANTRY", "BATTLELINE", "KHORNE BERZERKERS"],
	points: [
		{ models: 10, cost: 180 },
		{ models: 20, cost: 340 },
	],
	models: [
		{
			name: "Khorne Berzerker",
			count: 10,
			maxCount: 20,
			toughness: 5,
			wounds: 2,
			save: 3,
		},
	],
	weapons: [
		arm("Bolt pistol", "ranged", { attacks: "1", keywords: ["PISTOL"] }),
		arm("Chainblade", "melee", { attacks: "3", strength: 5, ap: 1 }),
	],
});

const UNITS: Unit[] = [
	INTERCESSORS,
	HELLBLASTERS,
	CAPTAIN,
	REDEMPTOR,
	BOYZ,
	NOBZ,
	WARBOSS,
	BIG_MEK,
	DEFF_DREAD,
	BERZERKERS,
];

/**
 * The units that the tests play with, in place of those that `npm run update-units` downloads. They're called like real
 * ones, but their profiles are simpler, and no update of the real ones changes them.
 */
export const CATALOGUE: Catalogue = {
	updated: UPDATED,
	units: UNITS,
	detachments: [
		{
			id: "gladius",
			name: "Gladius Task Force",
			army: "Space Marines",
			abilities: [],
			enhancements: [
				{
					id: "fire-discipline",
					name: "Fire Discipline",
					cost: 25,
					abilities: [
						{
							name: "Fire Discipline",
							side: "attack",
							effects: [{ type: "keyword", value: "SUSTAINED HITS 1" }],
						},
					],
				},
			],
		},
		{
			id: "firestorm",
			name: "Firestorm Assault Force",
			army: "Space Marines",
			abilities: [],
			enhancements: [],
			uncounted: [{ name: "Trial by Fire", side: "attack" }],
		},
		{
			id: "war-horde",
			name: "War Horde",
			army: "Orks",
			abilities: [
				{
					name: "Get Stuck In",
					side: "attack",
					effects: [{ type: "keyword", value: "SUSTAINED HITS 1" }],
				},
			],
			enhancements: [],
		},
	],
	stratagems: [
		{
			id: "storm-of-fire",
			name: "Storm of Fire",
			turn: "own",
			attacks: ["ranged"],
			detachment: "gladius",
			versions: [
				{
					cp: 1,
					abilities: [
						{
							name: "Storm of Fire",
							side: "attack",
							effects: [{ type: "woundRoll", value: 1 }],
						},
					],
				},
			],
		},
	],
};

/** What the full profiles of these units show besides. */
export const DETAILS: DetailsCatalogue = {
	updated: UPDATED,
	units: Object.fromEntries(
		UNITS.map(({ id, faction, uncounted = [] }) => [
			id,
			{
				abilities: [
					{ name: "Deep Strike", kind: "core" },
					...uncounted.map(({ name }) => ({
						name,
						kind: "datasheet" as const,
					})),
					// The only one that counts, which the full profile has first.
					{ name: "Attached Unit", kind: "datasheet" },
				],
				factionKeywords: [faction.toUpperCase()],
			},
		]),
	),
};
