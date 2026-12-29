import { describe, expect, test } from "@jest/globals";
import { buildCatalogue } from "..";
import { parseTable, type Tables } from "../tables";
import { findUndescribedWargear, readFactionWargear } from "../wargear";
import { DRONES } from "./fixtures";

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
		Detachment_abilities: [],
		Enhancements: [],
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
	const { rows } = parseTable("﻿id|text|\r\n1|one\r\ntwo|\r\n2|three|\r\n");
	expect(rows).toEqual([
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

	test("keep what only their full profile shows", () => {
		const profile = {
			...MODEL,
			name: "Squad",
			M: '6"',
			Ld: "6+",
			OC: "2",
			inv_sv: "5",
			inv_sv_descr: "* against ranged attacks only",
		};
		const [model] = importUnit({ Datasheets_models: [profile] }).models;
		expect(model).toMatchObject({
			movement: '6"',
			leadership: "6+",
			objectiveControl: "2",
			invulnerable: 5,
			invulnerableNote: "Against ranged attacks only",
		});
	});

	test("say in a few words when their invulnerable save is better", () => {
		const profile = {
			...MODEL,
			name: "Squad",
			inv_sv: "5",
			inv_sv_descr:
				"* This invulnerable save is improved to 4+ against melee attacks.",
		};
		const [model] = importUnit({ Datasheets_models: [profile] }).models;
		expect(model).toMatchObject({
			invulnerable: 5,
			invulnerableNote: "4+ against melee attacks",
		});
		expect(model).not.toHaveProperty("invulnerableAgainst");
	});

	test("leave out the characteristics that they don't have", () => {
		const profile = { ...MODEL, name: "Squad", M: "-", Ld: "6+", OC: "-" };
		const [model] = importUnit({ Datasheets_models: [profile] }).models;
		expect(model).not.toHaveProperty("movement");
		expect(model).not.toHaveProperty("objectiveControl");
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

test("units of Warhammer Legends are left out", () => {
	const [datasheet] = createTables().Datasheets;
	const options = [
		{
			datasheet_id: "1",
			description: "Any number of models can each have 1 shield drone.",
		},
	];
	const current = createTables({ Datasheets_options: options });
	const legends = createTables({
		Source: [{ id: "9", name: "Space Marines (Warhammer Legends)" }],
		Datasheets: [{ ...datasheet, source_id: "9" }],
		Datasheets_options: options,
	});

	expect(buildCatalogue(current).units).toHaveLength(1);
	expect(buildCatalogue(legends).units).toEqual([]);
	// Their wargear isn't looked for either.
	expect(findUndescribedWargear(current).size).toBe(1);
	expect(findUndescribedWargear(legends).size).toBe(0);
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

describe("abilities that inflict mortal wounds", () => {
	const roll =
		"roll one D6: on a 4+, that enemy unit suffers D3 mortal wounds.";
	const charge = {
		datasheet_id: "1",
		name: "Hammer of Wrath",
		type: "Datasheet",
		description: `Each time this unit ends a Charge move, select one enemy unit, then ${roll}`,
	};
	const shock = {
		...charge,
		name: "Shock Waves",
		description: `In your Shooting phase, each time you select a target for this model's plasma gun, roll one D6: on a 4+, the unit being rolled for is struck by waves. After resolving those attacks, each unit struck by waves suffers D3 mortal wounds.`,
	};
	const read = (tables: Partial<Tables>) =>
		importUnit(tables).abilities.map(({ name, optional, weapon }) => ({
			name,
			...(optional && { optional }),
			...(weapon && { weapon }),
		}));

	test("come after the others, which keep their places", () => {
		const [datasheet] = createTables().Datasheets;
		const damaged_description =
			"While this model has 1-4 wounds remaining, each time this model makes an attack, subtract 1 from the Hit roll.";
		const fury = {
			...charge,
			name: "Fury",
			description: "This unit's melee attacks have: +1 A.",
		};

		expect(
			read({
				Datasheets: [{ ...datasheet, damaged_description }],
				Datasheets_abilities: [charge, fury],
			}),
		).toEqual([
			{ name: "Fury" },
			{ name: "Damaged", optional: true },
			{ name: "Hammer of Wrath" },
		]);
	});

	test("are about the weapon of the datasheet that they name", () => {
		expect(read({ Datasheets_abilities: [shock] })).toEqual([
			{ name: "Shock Waves", weapon: "Plasma gun" },
		]);
	});

	test("start switched off if they come with wargear that isn't standard", () => {
		const mine = { ...charge, name: "Melta Mine", type: "Wargear" };

		expect(read({ Datasheets_abilities: [mine] })).toEqual([
			{ name: "Melta Mine", optional: true },
		]);
	});

	test("are always used by units without weapons", () => {
		const spores = {
			...charge,
			name: "Floating Death",
			description: `Each time this unit ends a move, select one enemy unit. That model in this unit is destroyed, then ${roll}`,
		};

		expect(read({ Datasheets_abilities: [spores] })).toEqual([
			{ name: "Floating Death", optional: true },
		]);
		expect(
			read({ Datasheets_abilities: [spores], Datasheets_wargear: [] }),
		).toEqual([{ name: "Floating Death" }]);
	});

	test("can be psychic abilities, which the player decides to use", () => {
		const assault = {
			...charge,
			name: "Telepathic Assault (psychic level 1)",
			type: "Psychic",
			description:
				'In your Shooting phase, select one visible enemy unit within 24" of this unit. That enemy unit suffers 2D3 mortal wounds.',
		};

		expect(importUnit({ Datasheets_abilities: [assault] }).abilities).toEqual([
			{
				name: "Telepathic Assault",
				side: "attack",
				effects: [
					{
						type: "mortalWounds",
						value: 1,
						dice: 1,
						wounds: "2D3",
						keywords: ["PSYCHIC"],
						when: { attack: "ranged" },
					},
				],
				optional: true,
			},
		]);
	});
});

test("rules that can change a fight are named if the import doesn't understand them", () => {
	const change = "you can change one Hit roll for this unit to a 6.";
	const { units, detachments, stratagems } = buildCatalogue(
		createTables({
			Datasheets_abilities: [
				{
					datasheet_id: "1",
					type: "Datasheet",
					name: "Luck",
					description: change,
				},
				{
					datasheet_id: "1",
					type: "Datasheet",
					name: "Aim",
					description: "This unit's attacks have [LETHAL HITS].",
				},
			],
			Detachments: [{ id: "host", faction_id: "SM", name: "Host" }],
			Detachment_abilities: [
				{ detachment_id: "host", name: "Fate", description: change },
			],
			Stratagems: [
				{
					id: "7",
					detachment_id: "host",
					name: "CHANCE",
					description: `WHEN: Fight phase. TARGET: One unit from your army. EFFECT: ${change}`,
				},
			],
			Datasheets_stratagems: [{ datasheet_id: "1", stratagem_id: "7" }],
		}),
	);

	expect(units[0]).toMatchObject({
		abilities: [{ name: "Aim" }],
		uncounted: [{ name: "Luck", side: "attack" }],
		stratagems: ["7"],
	});
	expect(detachments[0]).toMatchObject({
		abilities: [],
		uncounted: [
			{ name: "Fate", side: "attack" },
			{ name: "Chance", side: "attack", attack: "melee", stratagem: "7" },
		],
	});
	expect(stratagems).toEqual([]);
	// Most units have none.
	expect(importUnit()).not.toHaveProperty("uncounted");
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

describe("a big model that's damaged", () => {
	const importDamaged = (change: string) => {
		const [datasheet] = createTables().Datasheets;
		const damaged_description = `While this model has 1-4 wounds remaining, ${change}`;
		return importUnit({ Datasheets: [{ ...datasheet, damaged_description }] });
	};
	const damaged = {
		name: "Damaged",
		side: "attack",
		single: true,
		optional: true,
	};

	test("mostly fights worse", () => {
		const { abilities } = importDamaged(
			"each time this model makes an attack, subtract 1 from the Hit roll.",
		);

		expect(abilities).toEqual([
			{ ...damaged, effects: [{ type: "hitRoll", value: -1 }] },
		]);
	});

	test("can fight better with one of its weapons", () => {
		const { abilities } = importDamaged(
			"add 2 to the Attacks characteristic of this model's plasma gun.",
		);

		expect(abilities).toEqual([
			{
				...damaged,
				weapon: "Plasma gun",
				effects: [{ type: "attacks", value: 2, when: { attack: "ranged" } }],
			},
		]);
	});

	test("can change its fights in a way that isn't counted", () => {
		const { abilities, uncounted } = importDamaged(
			"the Attacks characteristics of all of its weapons are halved.",
		);

		expect(abilities).toEqual([]);
		expect(uncounted).toEqual([{ name: "Damaged", side: "attack" }]);
	});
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

	test("of some models of a kind are counted for those models", () => {
		const [datasheet] = createTables().Datasheets;
		const loadout =
			"<b>The Sergeant is equipped with:</b> pistol; sword.<br><b>One Trooper is equipped with:</b> plasma gun; knife.<br><b>Every other model is equipped with:</b> rifle; knife.";
		const { weapons } = importUnit({ Datasheets: [{ ...datasheet, loadout }] });

		// One of the four Troopers has the plasma gun, and the other three have rifles.
		expect(weapons.map(({ name, used }) => [name, used])).toEqual([
			["Pistol", [1, 0]],
			["Rifle", [0, 0.75]],
			["Plasma gun", [0, 0.25]],
			["Sword", [1, 0]],
			["Knife", [0, 1]],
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

	expect(catalogue.detachments).toMatchObject([
		{ id: "gladius", name: "Gladius", army: "Space Marines" },
	]);
	expect(catalogue.stratagems.map(({ id }) => id)).toEqual(["fire"]);
	expect(catalogue.units[0]?.stratagems).toEqual(["fire"]);
});

test("units name their stratagems in the same order, whatever order the export has them in", () => {
	const ids = ["blaze", "ash", "cinder"];
	const catalogue = buildCatalogue(
		createTables({
			Detachments: [{ id: "gladius", faction_id: "SM", name: "Gladius" }],
			Stratagems: ids.map((id) => ({
				id,
				name: id.toUpperCase(),
				faction_id: "SM",
				turn: "Your turn",
				phase: "Shooting phase",
				cp_cost: "1",
				detachment_id: "gladius",
				description: "<b>EFFECT:</b> Your unit's attacks have [IGNORES COVER].",
			})),
			Datasheets_stratagems: ids.map((id) => ({
				datasheet_id: "1",
				stratagem_id: id,
			})),
		}),
	);

	expect(catalogue.units[0]?.stratagems).toEqual(["ash", "blaze", "cinder"]);
});

describe("wargear of the faction", () => {
	// A unit of the T'au Empire, whose drones only the faction's page describes.
	const tables = createTables({
		Factions: [{ id: "TAU", name: "T'au Empire" }],
		Datasheets: [
			{
				id: "1",
				name: "Battlesuits",
				faction_id: "TAU",
				loadout: "<b>Every model is equipped with:</b> rifle; sword.",
			},
		],
		Datasheets_options: [
			{
				datasheet_id: "1",
				description:
					'Any number of models can be equipped with up to two of the following, and can take duplicates:<ul style="list-style-type:circle"><li>1 gun drone</li><li>1 marker drone</li><li>1 shield drone</li></ul>',
			},
		],
	});

	test("is looked for when no datasheet describes it", () => {
		expect(findUndescribedWargear(tables)).toEqual(
			new Map([["TAU", ["gun drone", "marker drone", "shield drone"]]]),
		);
	});

	test("comes with its weapons and with what it does in a fight", () => {
		const [unit] = buildCatalogue(
			tables,
			readFactionWargear(DRONES, "TAU"),
		).units;
		const limit = { option: 0, takers: { count: 1, per: 1 }, each: 2, room: 2 };

		// Nothing tells what the marker drone does in a fight, so it's left out.
		expect(unit?.wargear).toEqual([
			{ name: "Gun drone", abilities: [], limit },
			{
				name: "Shield drone",
				abilities: [
					{
						name: "Shield drone",
						side: "defence",
						effects: [{ type: "wounds", value: 1 }],
						single: true,
					},
				],
				limit,
			},
		]);
		expect(unit?.weapons.at(-1)).toEqual({
			name: "Gun drone",
			type: "ranged",
			profiles: [
				{
					attacks: "2",
					skill: 5,
					strength: 5,
					ap: 0,
					damage: "1",
					keywords: ["ASSAULT", "TWIN-LINKED"],
					range: 20,
				},
			],
			used: [0, 0],
			replaces: [],
			wargear: "Gun drone",
		});
	});

	test("of other factions is left out", () => {
		const [unit] = buildCatalogue(
			tables,
			readFactionWargear(DRONES, "SM"),
		).units;
		expect(unit).not.toHaveProperty("wargear");
	});
});

describe("wargear of the datasheet", () => {
	const storm = {
		datasheet_id: "1",
		name: "Storm Shield",
		type: "Wargear",
		description: "This model has a 4+ InSv.",
	};

	test("only protects the models that carry it", () => {
		const unit = importUnit({
			Datasheets_options: [
				{
					datasheet_id: "1",
					description:
						"Any number of Troopers can each have their knife replaced with 1 storm shield.",
				},
			],
			Datasheets_abilities: [storm],
		});

		expect(unit.abilities).toEqual([]);
		expect(unit.wargear).toEqual([
			{
				name: "Storm Shield",
				abilities: [
					{
						name: "Storm Shield",
						side: "defence",
						effects: [{ type: "invulnerable", value: 4 }],
						single: true,
					},
				],
				// Only the Troopers can take one, each.
				limit: { option: 0, takers: { count: 1, model: 1 }, each: 1, room: 1 },
				replaces: ["Knife"],
			},
		]);
	});

	test("comes with the weapons of its choice, which replace those of their type", () => {
		const unit = importUnit({
			Datasheets_wargear: [
				...createTables().Datasheets_wargear,
				{ ...BLADE, ...PROFILE, name: "Hammer" },
			],
			Datasheets_options: [
				{
					datasheet_id: "1",
					description:
						"Any number of Troopers can each have their rifle and knife replaced with 1 hammer and 1 storm shield.",
				},
			],
			Datasheets_abilities: [storm],
		});

		// The hammer gives up the knife and the rifle, and the storm shield comes with it.
		expect(unit.wargear?.[0]).toMatchObject({ comesWith: ["Hammer"] });
		expect(unit.wargear?.[0]).not.toHaveProperty("replaces");
		expect(unit.weapons.find(({ name }) => name === "Hammer")).toMatchObject({
			replaces: ["Knife", "Rifle"],
		});
	});

	test("leaves the weapons alone if its choices leave the models different ones", () => {
		const unit = importUnit({
			Datasheets_options: [
				{
					datasheet_id: "1",
					description:
						"Any number of Troopers can each have their rifle and knife replaced with one of the following: 1 rifle and 1 storm shield, 1 knife and 1 storm shield",
				},
			],
			Datasheets_abilities: [storm],
		});

		expect(unit.wargear?.[0]).not.toHaveProperty("replaces");
		expect(unit.wargear?.[0]).not.toHaveProperty("comesWith");
	});

	test("that every model has can be swapped", () => {
		const [datasheet] = createTables().Datasheets;
		const unit = importUnit({
			Datasheets: [
				{
					...datasheet,
					loadout: "<b>Every model is equipped with:</b> rifle; slabshield.",
				},
			],
			Datasheets_options: [
				{
					datasheet_id: "1",
					description:
						"Any number of models can each have their slabshield replaced with 1 brute shield.",
				},
			],
			Datasheets_abilities: [
				{ ...storm, name: "Slabshield", description: "This model has +1 W ." },
				{ ...storm, name: "Brute Shield" },
			],
		});

		const limit = { option: 0, takers: { count: 1, per: 1 }, each: 1, room: 1 };
		expect(unit.wargear).toEqual([
			{
				name: "Slabshield",
				abilities: [
					{
						name: "Slabshield",
						side: "defence",
						effects: [{ type: "wounds", value: 1 }],
						single: true,
					},
				],
				limit,
				standard: [{ count: 1, per: 1 }],
			},
			{
				name: "Brute Shield",
				abilities: [
					{
						name: "Brute Shield",
						side: "defence",
						effects: [{ type: "invulnerable", value: 4 }],
						single: true,
					},
				],
				limit,
				replaces: ["Slabshield"],
			},
		]);
	});

	test("leaves out what it does for a weapon that the datasheet doesn't have", () => {
		const unit = importUnit({
			Datasheets_options: [
				{
					datasheet_id: "1",
					description:
						"Any number of Troopers can each be equipped with 1 targeter.",
				},
			],
			Datasheets_abilities: [
				{
					...storm,
					name: "Targeter",
					description:
						"Attacks made with this model's lascannon weapon have +1 to hit rolls. This model has +1 W .",
				},
			],
		});

		expect(unit.wargear?.[0]?.abilities).toEqual([
			{
				name: "Targeter",
				side: "defence",
				effects: [{ type: "wounds", value: 1 }],
				single: true,
			},
		]);
	});

	test("can be for all of its models to use, once for each piece", () => {
		const unit = importUnit({
			Datasheets_options: [
				{
					datasheet_id: "1",
					description:
						"For every 5 models in this unit, it can have 1 Lucky Charm token.",
				},
			],
			Datasheets_abilities: [
				{
					...storm,
					name: "Lucky Charm Token",
					description:
						"Once per battle for each Lucky Charm token this unit has, you can change the result of one Hit roll made for a model in this unit (excluding CHARACTER models) to an unmodified 6.",
				},
			],
		});

		expect(unit.abilities).toEqual([]);
		expect(unit.wargear).toEqual([
			{
				name: "Lucky Charm Token",
				abilities: [
					{
						name: "Lucky Charm Token",
						side: "attack",
						effects: [{ type: "changeToSix", value: 1, rolls: ["hit"] }],
						single: true,
						// It only works once per battle.
						optional: true,
					},
				],
				pooled: true,
				limit: { option: 0, takers: { count: 1, per: 5 }, each: 1, room: 1 },
			},
		]);
	});

	test("of a single model is one of its abilities", () => {
		const unit = importUnit({
			Datasheets_unit_composition: [
				{ datasheet_id: "1", description: "1 Captain" },
			],
			Datasheets_abilities: [storm],
		});

		// The model might not have it.
		expect(unit.abilities).toEqual([
			{
				name: "Storm Shield",
				side: "defence",
				effects: [{ type: "invulnerable", value: 4 }],
				single: true,
				optional: true,
			},
		]);
		expect(unit).not.toHaveProperty("wargear");
	});
});
