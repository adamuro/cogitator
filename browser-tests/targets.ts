import { EXAMPLE_IDS } from "@/battle/example";
import type { AttackType } from "@/simulation/types";
import { createBestUnit, createTarget } from "@/targets/tests/fixtures";
import type { BestUnit, Target } from "@/targets/types";
import { CATALOGUE } from "./catalogue";
import { lengthen } from "./long-names";

/** Units with the points that they need, and the weapons that do most of the damage. */
type Rows = [names: string, needed: number, weapons: string][];

/** The best units of each army, the same against every target. */
const ARMIES: Record<string, { partOf?: string; ranged: Rows; melee: Rows }> = {
	"Blood Angels": {
		partOf: "Space Marines",
		ranged: [],
		melee: [["Sanguinary Guard", 130, "3 Encarmine blade"]],
	},
	"Leagues of Votann": {
		ranged: [
			[
				"Hearthkyn Warriors + Kâhl",
				475,
				"8 Autoch-pattern bolter, 1 HYLas rotary cannon, 1 Magna-rail rifle, 1 Volkanite disintegrator, 1 Autoch-pattern combi-bolter",
			],
		],
		melee: [],
	},
	Orks: {
		// More of them than show next to those of other armies.
		ranged: [
			["Lootas", 190, "8 Deffgun"],
			["Boyz + Big Mek with Shokk Attack Gun", 235, "1 Shokk attack gun"],
			["Deff Dread", 320, "2 Big shoota"],
			["Nobz", 410, "5 Kombi-weapon"],
			["Tankbustas", 415, "5 Rokkit launcha"],
		],
		melee: [
			["Nobz + Warboss", 110, "5 Big choppa, 1 Power klaw"],
			["Deff Dread", 155, "4 Dread klaw"],
		],
	},
	"Space Marines": {
		ranged: [
			["Hellblaster Squad + Captain", 145, "5 Plasma incinerator"],
			[
				"Redemptor Dreadnought",
				230,
				"1 Macro plasma incinerator, 1 Onslaught gatling cannon",
			],
		],
		melee: [["Redemptor Dreadnought", 260, "1 Redemptor fist"]],
	},
	"Space Wolves": { partOf: "Space Marines", ranged: [], melee: [] },
	"World Eaters": {
		ranged: [],
		melee: [["Khorne Berzerkers", 175, "10 Chainblade"]],
	},
};

const IDS = new Map(CATALOGUE.units.map(({ id, name }) => [name, id]));

/** Lists the best units against a target. Those that the tests play with open their fights in the app. */
function listUnits(target: string): BestUnit[] {
	const getUnits = (army: string, type: AttackType, rows: Rows) =>
		rows.map(([listed, needed, weapons]) => {
			const names = listed.split(" + ");
			return createBestUnit({
				army,
				type,
				names,
				needed,
				weapons: weapons.split(", ").map((weapon) => {
					const [count, ...words] = weapon.split(" ");
					return { count: Number(count), name: words.join(" ") };
				}),
				fight: {
					v: 1,
					u: [names.map((name) => IDS.get(name) ?? name), [target]],
					g: [null, null],
					...(type === "melee" && {
						x: { attackType: "melee", situation: { charged: true } },
					}),
				},
			});
		});
	return Object.entries(ARMIES).flatMap(([army, { ranged, melee }]) => [
		...getUnits(army, "ranged", ranged),
		...getUnits(army, "melee", melee),
	]);
}

function createPage(target: Pick<Target, "id"> & Partial<Target>): Target {
	const { name = "" } = target;
	return createTarget({
		phrase: name,
		armies: Object.entries(ARMIES).map(([army, { partOf }]) => ({
			name: army,
			...(partOf && { partOf }),
		})),
		units: listUnits(target.id),
		...target,
	});
}

const NOBZ = createPage({
	id: "nobz",
	name: "Nobz",
	army: "Orks",
	points: 105,
	models: [{ name: "Nob", count: 5, toughness: 5, save: 4, wounds: 2 }],
});

/** The targets that have a page in the tests, in place of those that the workflow works out. */
export const TARGETS: Record<string, Target> = {
	nobz: NOBZ,
	"deff-dread": createPage({
		id: "deff-dread",
		name: "Deff Dread",
		phrase: "a Deff Dread",
		army: "Orks",
		points: 120,
		models: [
			{ name: "Deff Dread", count: 1, toughness: 9, save: 2, wounds: 8 },
		],
	}),
	"khorne-berzerkers": createPage({
		id: EXAMPLE_IDS.defender,
		name: "Khorne Berzerkers",
		army: "World Eaters",
		points: 180,
		models: [
			{
				name: "Khorne Berzerker",
				count: 10,
				toughness: 5,
				save: 3,
				wounds: 2,
			},
		],
	}),
	// With the longest names, and everything that a profile can have.
	"long-names": JSON.parse(
		lengthen(
			JSON.stringify({
				...NOBZ,
				models: [
					{
						name: "C'tan Shard of the Nightbringer",
						count: 1,
						toughness: 12,
						save: 4,
						invulnerable: 4,
						feelNoPain: 5,
						wounds: 16,
					},
					{
						name: "Scarab Occult Terminators",
						count: 10,
						toughness: 5,
						save: 2,
						invulnerable: 4,
						wounds: 3,
					},
				],
			}),
		),
	),
};
