import { describe, expect, test } from "@jest/globals";
import { buildCatalogue } from "..";
import { type Tables, parseTable } from "../tables";

const MODEL = { datasheet_id: "1", T: "4", Sv: "3+", inv_sv: "-", W: "2" };
const RIFLE = { datasheet_id: "1", type: "Ranged", range: "24", A: "2" };
const BLADE = { datasheet_id: "1", type: "Melee", range: "Melee", A: "3" };
const PROFILE = { BS_WS: "3", S: "4", AP: "-1", D: "1" };

function createTables(tables: Partial<Tables> = {}): Tables {
	return {
		Last_update: [{ last_update: "2026-12-01 10:00:00" }],
		Factions: [{ id: "SM", name: "Space Marines" }],
		Source: [],
		Abilities: [{ id: "fnp", name: "Feel No Pain" }],
		Datasheets: [
			{
				id: "1",
				name: "Squad",
				faction_id: "SM",
				loadout:
					"<b>The Sergeant is equipped with:</b> pistol; sword.<br><b>Every Trooper is equipped with:</b> pistol; rifle; knife.",
			},
		],
		Datasheets_models: [{ ...MODEL, name: "Squad" }],
		Datasheets_models_cost: [
			{ datasheet_id: "1", description: "YOUR 1ST UNIT COSTS" },
			{ datasheet_id: "1", description: "5 models", cost: "80" },
			{ datasheet_id: "1", description: "10 models", cost: "150" },
			{ datasheet_id: "1", description: "YOUR 2ND+ UNIT COSTS" },
			{ datasheet_id: "1", description: "5 models", cost: "95" },
		],
		Datasheets_unit_composition: [
			{ datasheet_id: "1", description: "1 Sergeant" },
			{ datasheet_id: "1", description: "4-9 Troopers" },
		],
		Datasheets_wargear: [
			{ ...RIFLE, ...PROFILE, name: "Pistol", description: "pistol" },
			{
				...RIFLE,
				...PROFILE,
				name: "Rifle",
				description: "heavy, rapid fire 1",
			},
			{ ...RIFLE, ...PROFILE, name: "Plasma gun - standard" },
			{ ...RIFLE, ...PROFILE, name: "Plasma gun - supercharge", S: "8" },
			{ ...BLADE, ...PROFILE, name: "Sword" },
			{ ...BLADE, ...PROFILE, name: "Knife", AP: "0" },
		],
		Datasheets_options: [
			{
				datasheet_id: "1",
				description: "1 Trooper's rifle can be replaced with 1 plasma gun.",
			},
		],
		Datasheets_abilities: [],
		Datasheets_keywords: [{ datasheet_id: "1", keyword: "Infantry" }],
		Datasheets_leader: [],
		Detachments: [],
		Stratagems: [],
		Datasheets_stratagems: [],
		...tables,
	};
}

function importUnit(tables?: Partial<Tables>) {
	const [unit] = buildCatalogue(createTables(tables)).units;
	if (!unit) throw new Error("The unit wasn't imported.");
	return unit;
}

test("parses tables with cells that span several lines", () => {
	expect(parseTable("﻿id|text|\r\n1|one\r\ntwo|\r\n2|three|\r\n")).toEqual([
		{ id: "1", text: "one\ntwo" },
		{ id: "2", text: "three" },
	]);
});

describe("models", () => {
	test("have their own numbers and shared characteristics", () => {
		expect(importUnit().models).toEqual([
			{
				name: "Sergeant",
				count: 1,
				maxCount: 1,
				toughness: 4,
				wounds: 2,
				save: 3,
			},
			{
				name: "Troopers",
				count: 4,
				maxCount: 9,
				toughness: 4,
				wounds: 2,
				save: 3,
			},
		]);
	});

	test("get Feel No Pain from the core ability", () => {
		const ability = {
			datasheet_id: "1",
			ability_id: "fnp",
			type: "Core",
			parameter: "5+",
		};
		const { models } = importUnit({ Datasheets_abilities: [ability] });
		expect(models.map(({ feelNoPain }) => feelNoPain)).toEqual([5, 5]);
	});
});

test("the first unit is the cheapest", () => {
	expect(importUnit().points).toEqual([
		{ models: 5, cost: 80 },
		{ models: 10, cost: 150 },
	]);
});

test("abilities that can only be used a few times per battle start switched off", () => {
	const ability = {
		datasheet_id: "1",
		name: "Stealth Drones",
		type: "Datasheet",
		description:
			"Twice per battle, after an attack has been allocated to this model, you can change the Damage characteristic of that attack to 0.",
	};
	const { abilities } = importUnit({ Datasheets_abilities: [ability] });

	expect(abilities).toContainEqual(
		expect.objectContaining({ name: "Stealth Drones", optional: true }),
	);
});

describe("dice that replace rolls", () => {
	const rule =
		"Keep your Miracle dice to one side - this is your Miracle dice pool. Before making a dice roll, select one of the dice from your Miracle dice pool to substitute that dice roll.";

	test("come from an ability of the unit", () => {
		const unit = importUnit({
			Abilities: [{ id: "faith", name: "Acts of Faith", description: rule }],
			Datasheets_abilities: [
				{ datasheet_id: "1", ability_id: "faith", type: "Faction" },
			],
		});

		expect(unit.dice).toBe("Miracle dice");
	});

	test("come from the army if no unit has that ability", () => {
		const description = rule.replaceAll("Miracle", "Fate");
		const unit = importUnit({
			Abilities: [{ id: "fate", faction_id: "SM", description }],
		});

		expect(unit.dice).toBe("Fate dice");
	});

	test("are only for some armies", () => {
		expect(importUnit().dice).toBeUndefined();
	});
});

test("big models fight worse while they're damaged", () => {
	const [datasheet] = createTables().Datasheets;
	const damaged_description =
		"While this model has 1-4 wounds remaining, each time this model makes an attack, subtract 1 from the Hit roll.";

	expect(
		importUnit({ Datasheets: [{ ...datasheet, damaged_description }] })
			.abilities,
	).toEqual([
		{
			name: "Damaged",
			side: "attack",
			effects: [{ type: "hitRoll", value: -1 }],
			single: true,
			optional: true,
		},
	]);
});

describe("weapons", () => {
	const weapons = importUnit().weapons;
	const getWeapon = (name: string) =>
		weapons.find((weapon) => weapon.name === name);

	test("are used by the models that carry them", () => {
		expect(getWeapon("Rifle")?.used).toEqual([0, 1]);
		expect(getWeapon("Sword")?.used).toEqual([1, 0]);
		expect(getWeapon("Knife")?.used).toEqual([0, 1]);
	});

	test("leave out pistols when a model has a better gun", () => {
		expect(getWeapon("Pistol")?.used).toEqual([1, 0]);
	});

	test("are recognised in loadouts that use other names", () => {
		const [datasheet] = createTables().Datasheets;
		const { weapons } = importUnit({
			Datasheets: [
				{
					...datasheet,
					loadout:
						"<b>The Sergeant is equipped with:</b> bolt gun - standard; force stave;<br>horns.<br><b>The Troopers are both equipped with:</b> knives.",
				},
			],
			Datasheets_wargear: [
				{ ...RIFLE, ...PROFILE, name: "Boltgun - standard" },
				{ ...BLADE, ...PROFILE, name: "Horns", description: "extra attacks" },
				{ ...BLADE, ...PROFILE, name: "Knife" },
				{ ...BLADE, ...PROFILE, name: "Magus stave" },
			],
		});

		expect(weapons.map(({ name, used }) => [name, used])).toEqual([
			["Boltgun", [1, 0]],
			["Horns", [1, 0]],
			["Knife", [0, 1]],
			["Magus stave", [1, 0]],
		]);
	});

	test("are shared with models that no loadout mentions", () => {
		const [datasheet] = createTables().Datasheets;
		const loadout = "Every Trooper is equipped with: rifle; knife.";
		const { weapons } = importUnit({ Datasheets: [{ ...datasheet, loadout }] });

		expect(weapons.find(({ name }) => name === "Rifle")?.used).toEqual([1, 1]);
	});

	test("combine their profiles", () => {
		const profiles = getWeapon("Plasma gun")?.profiles;
		expect(profiles?.map(({ name, strength }) => [name, strength])).toEqual([
			["Standard", 4],
			["Supercharge", 8],
		]);
	});

	test("know what they replace", () => {
		expect(getWeapon("Plasma gun")?.replaces).toEqual(["Rifle"]);
	});

	test("keep their abilities", () => {
		expect(getWeapon("Rifle")?.profiles[0]).toEqual({
			range: 24,
			attacks: "2",
			skill: 3,
			strength: 4,
			ap: 1,
			damage: "1",
			keywords: ["HEAVY", "RAPID FIRE 1"],
		});
	});
});

test("units can use the stratagems that change their attacks", () => {
	const stratagem = {
		faction_id: "SM",
		turn: "Your turn",
		phase: "Shooting phase",
		cp_cost: "1",
		detachment_id: "gladius",
	};
	const catalogue = buildCatalogue(
		createTables({
			Detachments: [{ id: "gladius", faction_id: "SM", name: "Gladius" }],
			Stratagems: [
				{
					...stratagem,
					id: "fire",
					name: "STORM OF FIRE",
					description:
						"<b>EFFECT:</b> Your unit's attacks have [IGNORES COVER].",
				},
				{
					...stratagem,
					id: "move",
					name: "ADVANCE",
					description: "<b>EFFECT:</b> Your unit can advance and shoot.",
				},
			],
			Datasheets_stratagems: [
				{ datasheet_id: "1", stratagem_id: "fire" },
				{ datasheet_id: "1", stratagem_id: "move" },
			],
		}),
	);

	expect(catalogue.detachments).toEqual([
		{ id: "gladius", name: "Gladius", army: "Space Marines" },
	]);
	expect(catalogue.stratagems.map(({ id }) => id)).toEqual(["fire"]);
	expect(catalogue.units[0]?.stratagems).toEqual(["fire"]);
});
