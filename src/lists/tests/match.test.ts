import { describe, expect, it } from "@jest/globals";
import { createSquad, createWeapon } from "@/battle/tests/fixtures";
import type { BattleUnit } from "@/battle/types";
import { getUnitName, getWeaponCount } from "@/battle/unit";
import type { DetailsCatalogue } from "@/catalogue/types";
import { matchList } from "../match";
import type { ReadUnit } from "../types";
import { catalogue, createList, models, SQUAD } from "./fixtures";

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

	it("keep a name that is the one of their detachment", () => {
		const named = matchList(
			{ ...createList([SQUAD]), name: "Gladius Task Force" },
			catalogue,
		);
		const exported = matchList(
			{
				// The player and the list builder have both named it.
				name: "Gladius Task Force - Space Marines - Gladius Task Force",
				about: [],
				units: [SQUAD],
			},
			catalogue,
		);

		expect(named).toMatchObject({
			name: "Gladius Task Force",
			detachments: ["gladius"],
		});
		expect(exported).toMatchObject({
			name: "Gladius Task Force",
			detachments: ["gladius"],
		});
	});

	it("aren't in a detachment that they're only named after", () => {
		const name = "Firestorm Assault Force";
		// The text of a list says its name as well.
		const about = [name, "Space Marines", "Gladius Task Force"];
		const list = matchList({ ...createList([SQUAD], about), name }, catalogue);

		expect(list).toMatchObject({ name, detachments: ["gladius"] });
	});

	it("can name their army in their own name only", () => {
		const list = matchList(
			{
				name: "World Eaters - Skulls",
				about: [],
				units: [{ name: "Chaos Rhino", items: [] }],
			},
			catalogue,
		);

		expect(list).toMatchObject({ name: "Skulls", army: "World Eaters" });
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

	it("have a weapon that's named like their only model", () => {
		const cannon = createSquad({
			id: "cannon",
			name: "Skull Cannon",
			armies: ["Space Marines"],
			models: [
				{
					name: "Skull Cannon",
					count: 1,
					maxCount: 1,
					toughness: 9,
					wounds: 10,
					save: 3,
				},
			],
			weapons: [
				createWeapon({ name: "Skull cannon" }),
				createWeapon({ name: "Biting maw", type: "melee" }),
			],
		});
		const list = matchList(
			createList([
				{
					name: "Skull Cannon",
					items: [
						{ name: "Biting maw", count: 1 },
						{ name: "Skull cannon", count: 1 },
					],
				},
			]),
			{ ...catalogue, units: [...catalogue.units, cannon] },
		);

		const [imported] = list.units;
		expect(imported && describeUnit(imported.unit).weapons).toEqual({
			"Biting maw": 1,
			"Skull cannon": 1,
		});
	});

	it("are only guessed from words of their names if their weapons fit too", () => {
		const lancers = createSquad({
			id: "lancers",
			name: "Venatari with Verutum Lances",
			armies: ["Space Marines"],
			weapons: [createWeapon({ name: "Verutum lance" })],
		});
		const name = "Venatari Custodians with Lances";
		const guess = (...weapons: string[]) =>
			matchList(
				createList([
					{ name, items: weapons.map((name) => ({ name, count: 3 })) },
				]),
				{ ...catalogue, units: [lancers] },
			);

		expect(guess("Verutum lance").missing).toEqual([]);
		expect(guess().missing).toEqual([name]);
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
