import { describe, expect, it } from "@jest/globals";
import { readText } from "../text";

/** What the captain of the lists below has, once each. */
const CAPTAIN = [
	{ name: "Bolt Pistol", count: 1 },
	{ name: "Master-crafted Bolter", count: 1 },
	{ name: "Master-crafted Power Weapon", count: 1 },
];

/** The intercessors of the lists below: a sergeant with a plasma pistol and four others with bolt rifles. */
const INTERCESSORS = [
	{
		name: "Intercessor Sergeant",
		count: 1,
		items: [
			{ name: "Bolt Pistol", count: 1 },
			{ name: "Plasma Pistol", count: 1 },
			{ name: "Knives and Fists", count: 1 },
		],
	},
	{
		name: "Intercessor",
		count: 4,
		items: [
			{ name: "Bolt Pistol", count: 4 },
			{ name: "Bolt Rifle", count: 4 },
			{ name: "Knives and Fists", count: 4 },
		],
	},
];

describe("the export of the app", () => {
	const list = readText(`Night Watch (250 points)

Space Marines
Gladius Task Force
Strike Force (2,000 points)

Attached Units
Attached Unit 1

Captain (95 points)
• Attached as: Leader (Character)
  • Warlord
  • 1x Bolt Pistol
    1x Master-crafted Bolter
    1x Master-crafted Power Weapon
  • Enhancements: Artificer Armour (+10 pts)

Intercessor Squad (80 points)
• Attached as: Bodyguard
  • 1x Intercessor Sergeant
    • 1x Bolt Pistol
      1x Plasma Pistol
      1x Knives and Fists
  • 4x Intercessor
    • 4x Bolt Pistol
      4x Bolt Rifle
      4x Knives and Fists

BATTLELINE

Assault Intercessor Squad (75 points)
  • 5x Assault Intercessor
    • 5x Chainsword
      5x Heavy Bolt Pistol

Exported with App Version: v2.0.5 (128), Data Version: v1000`);

	it("names the list, its army and its detachments", () => {
		expect(list.name).toBe("Night Watch");
		expect(list.about).toEqual([
			"Night Watch",
			"Space Marines",
			"Gladius Task Force",
			"Strike Force (2,000 points)",
		]);
	});

	it("has the units with what each of their models has", () => {
		expect(list.units).toEqual([
			{
				name: "Captain",
				points: 95,
				enhancement: "Artificer Armour",
				group: 1,
				items: [{ name: "Warlord", count: 1 }, ...CAPTAIN],
			},
			{ name: "Intercessor Squad", points: 80, group: 1, items: INTERCESSORS },
			{
				name: "Assault Intercessor Squad",
				points: 75,
				items: [
					{
						name: "Assault Intercessor",
						count: 5,
						items: [
							{ name: "Chainsword", count: 5 },
							{ name: "Heavy Bolt Pistol", count: 5 },
						],
					},
				],
			},
		]);
	});
});

describe("the text exports of New Recruit", () => {
	it("say what each kind of model has after its name", () => {
		const list = readText(`Space Marines - Night Watch - [175 pts]

# ++ Army Roster ++ [175 pts]
## Configuration
List Name: Night Watch
Faction: Space Marines
Detachment: Gladius Task Force

## Character [95 pts]
Captain [95 pts]: Warlord, Bolt Pistol, Master-crafted Bolter, Master-crafted Power Weapon, Artificer Armour [10 pts]

## Battleline [80 pts]
Intercessor Squad [80 pts]:
• 1x Intercessor Sergeant: Bolt Pistol, Plasma Pistol, Knives and Fists
• 4x Intercessor: Bolt Pistol, Bolt Rifle, Knives and Fists`);

		expect(list.name).toBe("Night Watch");
		expect(list.about).toEqual(
			expect.arrayContaining(["Space Marines", "Gladius Task Force"]),
		);
		expect(list.units).toEqual([
			{
				name: "Captain",
				points: 95,
				enhancement: "Artificer Armour",
				items: [{ name: "Warlord", count: 1 }, ...CAPTAIN],
			},
			{ name: "Intercessor Squad", points: 80, items: INTERCESSORS },
		]);
	});

	it("give enhancements in the summary to the units they're on", () => {
		const list = readText(`+++++++++++++++++++++++++++++++++++++++++++++++
+ LIST NAME: Night Watch
+ FACTION KEYWORD: Imperium - Adeptus Astartes
+ DETACHMENT: Gladius Task Force
+ TOTAL ARMY POINTS: 240pts
+
+ WARLORD: Char1: Captain
+ ENHANCEMENT: Artificer Armour (on Char1: Captain)
& Purity Seal (on Char2: Lieutenant)
+ NUMBER OF UNITS: 3
+++++++++++++++++++++++++++++++++++++++++++++++

Char1: 1x Captain (95 pts): Bolt Pistol, Master-crafted Bolter, Master-crafted Power Weapon
Char2: 1x Lieutenant (65 pts): Heavy Bolt Pistol, Master-crafted Bolter

5x Intercessor Squad (80 pts): 
• 1x Intercessor Sergeant: Bolt Pistol, Plasma Pistol, Knives and Fists
• 4x Intercessor: Bolt Pistol, Bolt Rifle, Knives and Fists`);

		expect(list.name).toBe("Night Watch");
		expect(list.about).toEqual([
			"Imperium - Adeptus Astartes",
			"Gladius Task Force",
		]);
		expect(list.units).toEqual([
			{
				name: "Captain",
				points: 95,
				size: 1,
				enhancement: "Artificer Armour",
				items: CAPTAIN,
			},
			{
				name: "Lieutenant",
				points: 65,
				size: 1,
				enhancement: "Purity Seal",
				items: [
					{ name: "Heavy Bolt Pistol", count: 1 },
					{ name: "Master-crafted Bolter", count: 1 },
				],
			},
			{ name: "Intercessor Squad", points: 80, size: 5, items: INTERCESSORS },
		]);
	});

	it("count what some of the models have", () => {
		const list = readText(`CHARACTER

Char1: 1x Captain (95 pts): Bolt Pistol, Master-crafted Bolter, Master-crafted Power Weapon
Enhancement: Artificer Armour (+10 pts)

BATTLELINE

10x Intercessor Squad (160 pts)
• 9x Intercessor
    7 with Bolt Pistol, Bolt Rifle, Knives and Fists
    2 with Astartes Grenade Launcher, Bolt Pistol, Bolt Rifle, Knives and Fists
• 1x Intercessor Sergeant: Bolt Pistol, Plasma Pistol, Knives and Fists`);

		expect(list.units).toEqual([
			{
				name: "Captain",
				points: 95,
				size: 1,
				enhancement: "Artificer Armour",
				items: CAPTAIN,
			},
			{
				name: "Intercessor Squad",
				points: 160,
				size: 10,
				items: [
					{
						name: "Intercessor",
						count: 9,
						items: [
							{ name: "Bolt Pistol", count: 7 },
							{ name: "Bolt Rifle", count: 7 },
							{ name: "Knives and Fists", count: 7 },
							{ name: "Astartes Grenade Launcher", count: 2 },
							{ name: "Bolt Pistol", count: 2 },
							{ name: "Bolt Rifle", count: 2 },
							{ name: "Knives and Fists", count: 2 },
						],
					},
					INTERCESSORS[0],
				],
			},
		]);
	});
});

describe("the text of other list builders", () => {
	it("can name enhancements with a letter", () => {
		const list =
			readText(`Night Watch - Space Marines - Gladius Task Force (175 Points)


Character:
Captain (95 pts)
  • Bolt Pistol
  • Master-crafted Bolter
  • Master-crafted Power Weapon
  • E: Artificer Armour


Battleline:
Intercessor Squad (80 pts)
  • Intercessor Sergeant
    • Bolt Pistol
    • Plasma Pistol
    • Knives and Fists
  • 4x Intercessor
    • 4x Bolt Pistol
    • 4x Bolt Rifle
    • 4x Knives and Fists`);

		expect(list.name).toBe("Night Watch - Space Marines - Gladius Task Force");
		expect(list.units).toEqual([
			{
				name: "Captain",
				points: 95,
				enhancement: "Artificer Armour",
				items: CAPTAIN,
			},
			{ name: "Intercessor Squad", points: 80, items: INTERCESSORS },
		]);
	});

	it("can have stars or dashes for bullets", () => {
		const list = readText(`Intercessor Squad (80 points)
* 5x Intercessor
  - 5x Bolt Rifle`);

		expect(list.units).toEqual([
			{
				name: "Intercessor Squad",
				points: 80,
				items: [
					{
						name: "Intercessor",
						count: 5,
						items: [{ name: "Bolt Rifle", count: 5 }],
					},
				],
			},
		]);
	});
});

describe("copies of lists", () => {
	it("can have lost their line breaks", () => {
		const list = readText(
			"Intercessor Squad (80 points) • 5x Intercessor ◦ 5x Bolt Pistol 5x Bolt Rifle 5x Knives and Fists",
		);

		expect(list.units).toEqual([
			{
				name: "Intercessor Squad",
				points: 80,
				items: [
					{
						name: "Intercessor",
						count: 5,
						items: [
							{ name: "Bolt Pistol", count: 5 },
							{ name: "Bolt Rifle", count: 5 },
							{ name: "Knives and Fists", count: 5 },
						],
					},
				],
			},
		]);
	});

	it("can have tabs, other line breaks and spaces that don't break", () => {
		const list = readText(
			"Captain (95\u00a0points)\r\n\t•\u00a0Bolt Pistol\r\n\t• Master-crafted Bolter",
		);

		expect(list.units).toEqual([
			{
				name: "Captain",
				points: 95,
				items: [
					{ name: "Bolt Pistol", count: 1 },
					{ name: "Master-crafted Bolter", count: 1 },
				],
			},
		]);
	});

	it("keep the points of armies that cost thousands", () => {
		const list = readText(`Dreadnought Wall (1,250 points)

Space Marines

Redemptor Dreadnought (1,210 points)
  • 1x Redemptor Fist`);

		expect(list.units).toEqual([
			{
				name: "Redemptor Dreadnought",
				points: 1210,
				items: [{ name: "Redemptor Fist", count: 1 }],
			},
		]);
	});
});
