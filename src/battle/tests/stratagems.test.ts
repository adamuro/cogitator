import { describe, expect, test } from "@jest/globals";
import type { Stratagem } from "@/catalogue/types";
import type { Effect } from "@/simulation/effects";
import type { AttackType } from "@/simulation/types";
import { NO_DETACHMENTS } from "../detachments";
import { getBackfires } from "../mortal-wounds";
import {
	getAttackingWeapons,
	getFight,
	getRelevantSituation,
	NO_SITUATION,
} from "../simulation";
import {
	addStratagem,
	canUse,
	chooseOption,
	getDetachments,
	getImplied,
	getStratagemOptions,
	getUnitStratagems,
	isUsed,
	refreshStratagem,
} from "../stratagems";
import type { Battle, BattleStratagem, BattleUnit } from "../types";
import { attachUnit, createCustomUnit, createUnit } from "../unit";
import { createLeader, createSquad, createWeapon } from "./fixtures";

const plusOneToHit: Effect = { type: "hitRoll", value: 1 };
const minusOneToWound: Effect = { type: "woundRoll", value: -1 };

function createStratagem(stratagem: Partial<Stratagem> = {}): Stratagem {
	return {
		id: "fire",
		name: "Storm of Fire",
		turn: "own",
		attacks: ["ranged"],
		detachment: "gladius",
		versions: [
			{
				cp: 1,
				abilities: [
					{ name: "Storm of Fire", side: "attack", effects: [plusOneToHit] },
				],
			},
		],
		...stratagem,
	};
}

/** Stratagems for both sides of a fight, which the squad can be targeted with. */
const fire = createStratagem();
const wall = createStratagem({
	id: "wall",
	name: "Shield Wall",
	turn: "either",
	attacks: ["ranged", "melee"],
	versions: [
		{
			cp: 2,
			abilities: [
				{ name: "Shield Wall", side: "defence", effects: [minusOneToWound] },
			],
		},
	],
});
const other = createStratagem({ id: "other", detachment: "other" });
const catalogue = new Map(
	[fire, wall, other].map((stratagem) => [stratagem.id, stratagem]),
);
const squad = createSquad({ stratagems: ["fire", "wall", "other"] });
const leader = createLeader({ stratagems: ["leader"] });
const datasheets = new Map([squad, leader].map((unit) => [unit.id, unit]));

/** A detachment without a rule or enhancements that change a fight. */
const NO_RULES = { abilities: [], enhancements: [] };

function createSide(): BattleUnit {
	return createUnit(squad, "Faction");
}

describe("units", () => {
	test("can use the detachments of their army", () => {
		const detachments = [
			{ ...NO_RULES, id: "gladius", name: "Gladius", army: "Faction" },
			{ ...NO_RULES, id: "other", name: "Other", army: "Other army" },
		];

		expect(getDetachments(createSide(), datasheets, detachments)).toEqual([
			detachments[0],
		]);
	});

	test("can use the detachments that let another army take them, that army's first if it has them", () => {
		const detachments = [
			{ ...NO_RULES, id: "gladius", name: "Gladius", army: "Faction" },
			{ ...NO_RULES, id: "auxilia", name: "Auxilia", army: "Other army" },
			{ ...NO_RULES, id: "other", name: "Other", army: "Other army" },
		];
		const ally = { ...squad, allyOf: ["Other army"], allyIn: ["auxilia"] };
		const getIds = (army: string) =>
			getDetachments(
				createUnit(ally, army),
				new Map([[ally.id, ally]]),
				detachments,
			).map(({ id }) => id);

		expect(getIds("Faction")).toEqual(["gladius", "auxilia"]);
		expect(getIds("Other army")).toEqual(["auxilia", "gladius"]);
	});

	test("can be targeted with the stratagems for them, of every detachment", () => {
		const unlinked = createStratagem({ id: "unlinked" });
		const stratagems = getUnitStratagems(
			createSide(),
			datasheets,
			new Map([...catalogue, ["unlinked", unlinked]]),
		);
		expect(stratagems.map(({ id }) => id)).toEqual(["fire", "wall", "other"]);
	});

	test("can be targeted with the stratagems of their characters", () => {
		const led = createStratagem({ id: "leader" });
		const unit = attachUnit(createSide(), leader);
		const stratagems = getUnitStratagems(
			unit,
			datasheets,
			new Map([...catalogue, ["leader", led]]),
		);

		expect(stratagems.map(({ id }) => id)).toEqual([
			"fire",
			"wall",
			"other",
			"leader",
		]);
	});
});

describe("core stratagems", () => {
	const reroll = createStratagem({ id: "reroll", detachment: undefined });
	const explosives = createStratagem({
		id: "explosives",
		detachment: undefined,
		keywords: ["EXPLOSIVES", "GRENADES"],
	});
	const core = new Map([reroll, explosives].map((item) => [item.id, item]));
	const getIds = (unit: BattleUnit) =>
		getUnitStratagems(unit, datasheets, core).map(({ id }) => id);

	test("are for every unit, or for those with their keywords", () => {
		const grenadiers = createSquad({ keywords: ["INFANTRY", "GRENADES"] });

		expect(getIds(createSide())).toEqual(["reroll"]);
		expect(getIds(createUnit(grenadiers))).toEqual(["reroll", "explosives"]);
	});

	test("are for units whose characters have the keywords", () => {
		const unit = attachUnit(
			createSide(),
			createLeader({ keywords: ["CHARACTER", "EXPLOSIVES"] }),
		);

		expect(getIds(unit)).toEqual(["reroll", "explosives"]);
	});

	test("are for custom units too", () => {
		const unit = createCustomUnit("Test");
		const parts = unit.parts.map((part) => ({
			...part,
			keywords: ["GRENADES"],
		}));

		expect(getIds(unit)).toEqual(["reroll"]);
		expect(getIds({ ...unit, parts })).toEqual(["reroll", "explosives"]);
	});
});

describe("stratagems for one character", () => {
	const precision: Effect = {
		type: "keyword",
		value: "PRECISION",
		when: { attack: "melee" },
	};
	const challenge = createStratagem({
		id: "challenge",
		name: "Epic Challenge",
		turn: "either",
		attacks: ["melee"],
		detachment: undefined,
		keywords: ["CHARACTER"],
		forCharacter: true,
		versions: [
			{
				cp: 1,
				abilities: [
					{ name: "Epic Challenge", side: "attack", effects: [precision] },
				],
			},
		],
	});
	const getOptions = (unit: BattleUnit) =>
		getStratagemOptions(unit, [challenge], "attacker", "melee");
	/** How many of each weapon have Precision, and how many don't, once one of the characters has been chosen. */
	const getWeapons = (unit: BattleUnit, character = 0) => {
		const option = getOptions(unit)[character];
		if (!option) throw new Error("The unit doesn't have that character.");
		return getAttackingWeapons(
			addStratagem(unit, chooseOption(option), "attacker", "melee"),
			"melee",
		).map(({ profile, count, effects }) => [
			profile.name,
			count,
			effects.includes(precision),
		]);
	};
	const createBlade = (name: string, used: number[]) =>
		createWeapon({
			name,
			type: "melee",
			profiles: [
				{ name, attacks: "2", strength: 4, ap: 0, damage: "1", keywords: [] },
			],
			used,
		});
	const squad = createSquad({ weapons: [createBlade("Knife", [1])] });
	const captain = createLeader({
		id: "captain",
		weapons: [createBlade("Sword", [1])],
	});
	const champion = createLeader({
		id: "champion",
		weapons: [createBlade("Axe", [1])],
	});

	test("are an option for each of them", () => {
		const unit = [captain, champion].reduce(attachUnit, createUnit(squad));

		expect(getOptions(createUnit(squad))).toEqual([]);
		expect(getOptions(unit).map(({ model }) => model?.partId)).toEqual([
			"captain",
			"champion",
		]);
	});

	test("only change the attacks of that character", () => {
		const unit = [captain, champion].reduce(attachUnit, createUnit(squad));

		expect(getWeapons(unit)).toEqual([
			["Knife", 5, false],
			["Sword", 1, true],
			["Axe", 1, false],
		]);
		expect(getWeapons(unit, 1)).toEqual([
			["Knife", 5, false],
			["Sword", 1, false],
			["Axe", 1, true],
		]);
	});

	test("tell the character's weapons from those of the models of its datasheet", () => {
		const [trooper] = squad.models;
		const [commander] = captain.models;
		if (!trooper || !commander) throw new Error("There are no models.");
		const command = createSquad({
			keywords: ["INFANTRY", "CHARACTER"],
			models: [commander, { ...trooper, count: 4 }],
			weapons: [createBlade("Chainsword", [1, 1])],
		});

		expect(getWeapons(createUnit(command))).toEqual([
			["Chainsword", 4, false],
			["Chainsword", 1, true],
		]);
	});

	test("change one of several characters with the same profile", () => {
		const [commander] = captain.models;
		if (!commander) throw new Error("There is no model.");
		const heroes = createLeader({
			models: [{ ...commander, count: 4, maxCount: 4 }],
			weapons: [createBlade("Claws", [1])],
		});

		expect(getWeapons(createUnit(heroes))).toEqual([
			["Claws", 1, true],
			["Claws", 3, false],
		]);
	});

	test("are for the models of a custom unit that's a character", () => {
		const unit = createCustomUnit("Test");
		const parts = unit.parts.map((part) => ({
			...part,
			keywords: ["CHARACTER"],
		}));

		expect(getOptions(unit)).toEqual([]);
		expect(getOptions({ ...unit, parts })).toHaveLength(1);
	});

	test("are left out once the unit doesn't have the character any more", () => {
		const unit = attachUnit(createUnit(squad), captain);
		const [option] = getOptions(unit);
		if (!option) throw new Error("The unit has no character.");
		const used = chooseOption(option);

		expect(refreshStratagem(used, [challenge], unit)).toBe(used);
		expect(
			refreshStratagem(
				used,
				[challenge],
				attachUnit(createUnit(squad), champion),
			),
		).toBeNull();
	});
});

describe("stratagems that inflict mortal wounds", () => {
	/** Uses a stratagem with such a rule on a squad, and returns how it attacks. */
	const getWeapons = (
		effect: Partial<Extract<Effect, { type: "mortalWounds" }>>,
		{
			keywords = ["INFANTRY"],
			type = "ranged" as AttackType,
			attacker = attachUnit(createSide(), leader),
		} = {},
	) => {
		const effects: Effect[] = [
			{ type: "mortalWounds", value: 4, dice: 6, ...effect },
		];
		const stratagem = createStratagem({
			id: "explosives",
			attacks: ["ranged", "melee"],
			versions: [
				{ cp: 1, abilities: [{ name: "Explosives", side: "attack", effects }] },
			],
		});
		const fight = getFight({
			attacker,
			defender: createUnit(createSquad({ keywords })),
			attackType: type,
			situation: NO_SITUATION,
			stratagems: { attacker: { ...stratagem, version: 0 }, defender: null },
			detachments: NO_DETACHMENTS,
		});
		return fight?.attack.weapons ?? [];
	};

	test("go before the weapons, without changing them", () => {
		const weapons = getWeapons({ max: 6, backfire: 1 });

		expect(weapons.map(({ id }) => id)).toEqual([
			"explosives-0",
			createSide().weapons[0]?.id,
		]);
		expect(weapons[0]).toMatchObject({
			count: 1,
			profile: { attacks: "6" },
			mortalWounds: {
				name: "Explosives",
				results: [{ roll: 4, wounds: "1" }],
				max: 6,
				backfire: { roll: 1, wounds: "1" },
			},
		});
		expect(weapons[1]?.effects).toEqual([]);
	});

	test.each([
		["each model of the unit", "models", "6"],
		["each point of the highest Toughness", "toughness", "5"],
	] as const)("can roll a dice for %s", (_, dice, expected) => {
		expect(getWeapons({ dice })[0]?.profile.attacks).toBe(expected);
	});

	test("can need a target with a keyword", () => {
		const when = { target: "MONSTER/VEHICLE" };

		expect(getWeapons({ when })).toHaveLength(1);
		expect(getWeapons({ when }, { keywords: ["VEHICLE"] })).toHaveLength(2);
	});

	test("need someone to inflict them", () => {
		const unit = createSide();
		const attacker = {
			...unit,
			models: unit.models.map((model) => ({ ...model, count: 0 })),
		};

		expect(getWeapons({}, { attacker })).toEqual([]);
	});

	test("can cost the unit wounds of its own", () => {
		expect(getBackfires(getWeapons({ backfire: 1 }))).toEqual([
			["Explosives", 1],
		]);
		expect(
			getBackfires(getWeapons({ dice: 1, backfire: 6, ownWounds: "3D3" })),
		).toEqual([["Explosives", 6]]);
		expect(getBackfires(getWeapons({}))).toEqual([]);
	});

	test("don't depend on anything about the fight", () => {
		const [explosives] = getWeapons({});
		if (!explosives) throw new Error("There are no mortal wounds.");

		expect(getRelevantSituation([explosives], NO_SITUATION, [])).toEqual([]);
	});

	test("say how many dice the unit rolls", () => {
		const effects: Effect[] = [
			{ type: "mortalWounds", value: 3, dice: "models" },
		];
		const stratagem = createStratagem({
			versions: [
				{ cp: 1, abilities: [{ name: "Impact", side: "attack", effects }] },
			],
		});
		const [option] = getStratagemOptions(
			createSide(),
			[stratagem],
			"attacker",
			"ranged",
		);

		expect(option?.abilities).toEqual([
			{ effects: [{ ...effects[0], dice: 5 }] },
		]);
	});
});

test("stratagems for one weapon are only there for units with it", () => {
	const stomp = createStratagem({
		id: "stomp",
		turn: "either",
		attacks: ["melee"],
		versions: [
			{
				cp: 1,
				abilities: ["Knife", "Titanic feet"].map((weapon) => ({
					name: "Thunderstomp",
					side: "attack",
					effects: [{ type: "newAttacks", value: 12 }],
					weapon,
				})),
			},
		],
	});
	const getOptions = (weapons: string[]) =>
		getStratagemOptions(
			createUnit(
				createSquad({
					weapons: weapons.map((name) => createWeapon({ name, type: "melee" })),
				}),
			),
			[stomp],
			"attacker",
			"melee",
		).map(({ abilities }) => abilities.map(({ weapon }) => weapon));

	expect(getOptions(["Knife", "Sword"])).toEqual([["Knife"]]);
	expect(getOptions(["Sword"])).toEqual([]);

	const unit = createUnit(
		createSquad({
			weapons: ["Knife", "Sword"].map((name) =>
				createWeapon({ name, type: "melee" }),
			),
		}),
	);
	const fight = getFight({
		attacker: unit,
		defender: createSide(),
		attackType: "melee",
		situation: NO_SITUATION,
		stratagems: { attacker: { ...stomp, version: 0 }, defender: null },
		detachments: NO_DETACHMENTS,
	});
	expect(fight?.attack.weapons.map(({ effects }) => effects.length)).toEqual([
		1, 0,
	]);
});

test("stratagems of a detachment can be for some of its units only", () => {
	const ruse = createStratagem({ id: "ruse", keywords: ["ANHRATHE"] });
	const getIds = (keywords: string[]) => {
		const datasheet = createSquad({ stratagems: ["ruse"], keywords });
		return getUnitStratagems(
			createUnit(datasheet),
			new Map([[datasheet.id, datasheet]]),
			new Map([[ruse.id, ruse]]),
		).map(({ id }) => id);
	};

	expect(getIds(["AELDARI"])).toEqual([]);
	expect(getIds(["AELDARI", "ANHRATHE"])).toEqual(["ruse"]);
});

describe("stratagems with versions for some units", () => {
	const plusOneSkill: Effect = { type: "skill", value: 1 };
	const createAbility = (effect: Effect) => ({
		name: "Storm of Fire",
		side: "attack" as const,
		effects: [effect],
	});
	const kinds = createStratagem({
		versions: [
			{ cp: 1, abilities: [createAbility(plusOneSkill)], keywords: ["HERO"] },
			{ cp: 1, abilities: [createAbility(plusOneToHit)], excluded: ["HERO"] },
		],
	});
	const hero = createLeader({ keywords: ["CHARACTER", "HERO"] });
	const led = attachUnit(createSide(), hero);

	test("offer the one for the unit, with its characters", () => {
		const getVersions = (unit: BattleUnit) =>
			getStratagemOptions(unit, [kinds], "attacker", "ranged").map(
				({ version, abilities }) => [version, abilities[0]?.effects],
			);

		expect(getVersions(createSide())).toEqual([[1, [plusOneToHit]]]);
		expect(getVersions(led)).toEqual([[0, [plusOneSkill]]]);
	});

	test("use that one once the unit's characters change", () => {
		const used: BattleStratagem = { ...kinds, version: 0 };

		expect(refreshStratagem(used, [kinds], led)).toBe(used);
		expect(refreshStratagem(used, [kinds], createSide())?.version).toBe(1);
	});

	test("are left out if none is for the unit", () => {
		const versions = kinds.versions.slice(0, 1);
		const heroic: Stratagem = { ...kinds, versions };
		const used: BattleStratagem = { ...heroic, version: 0 };

		expect(
			getStratagemOptions(createSide(), [heroic], "attacker", "ranged"),
		).toEqual([]);
		expect(refreshStratagem(used, [heroic], createSide())).toBeNull();
	});

	test("only change the models that they name", () => {
		const fury = createStratagem({
			attacks: ["melee"],
			versions: [
				{
					cp: 1,
					abilities: [
						{
							...createAbility(plusOneToHit),
							keywords: ["HERO"],
							models: true,
						},
					],
				},
			],
		});
		const unit = addStratagem(
			led,
			{ ...fury, version: 0 },
			"attacker",
			"melee",
		);

		expect(
			getAttackingWeapons(unit, "melee").map(({ effects }) => effects),
		).toEqual([[], [plusOneToHit]]);
		expect(
			getStratagemOptions(createSide(), [fury], "attacker", "melee"),
		).toEqual([]);
	});
});

describe("stratagems", () => {
	test.each([
		["attacker", "ranged", "own", true],
		["attacker", "ranged", "opponent", false],
		["defender", "ranged", "own", false],
		["defender", "ranged", "opponent", true],
		["defender", "ranged", "either", true],
		["attacker", "melee", "opponent", true],
		["defender", "melee", "own", true],
	] as const)(
		"can be used by the %s for %s attacks in the %s turn: %s",
		(side, type, turn, expected) => {
			const stratagem = createStratagem({ turn, attacks: ["ranged", "melee"] });
			expect(canUse(stratagem, side, type)).toBe(expected);
		},
	);

	test("can only be used in their phase", () => {
		expect(canUse(fire, "attacker", "melee")).toBe(false);
	});

	test("are options for the side that they change", () => {
		const stratagems = [fire, wall];
		const attacker = getStratagemOptions(
			createSide(),
			stratagems,
			"attacker",
			"ranged",
		);
		const defender = getStratagemOptions(
			createSide(),
			stratagems,
			"defender",
			"ranged",
		);

		expect(attacker.map(({ stratagem }) => stratagem.id)).toEqual(["fire"]);
		expect(defender).toEqual([
			{
				stratagem: wall,
				version: 0,
				cp: 2,
				abilities: [{ effects: [minusOneToWound] }],
			},
		]);
	});

	test("only show the versions that differ for a side", () => {
		const attack = {
			name: "Both",
			side: "attack" as const,
			effects: [plusOneToHit],
		};
		const defence = {
			...attack,
			side: "defence" as const,
			effects: [minusOneToWound],
		};
		const both = createStratagem({
			turn: "either",
			versions: [
				{ cp: 1, abilities: [attack] },
				{ cp: 2, abilities: [attack, defence] },
			],
		});

		expect(
			getStratagemOptions(createSide(), [both], "attacker", "ranged"),
		).toHaveLength(1);
		expect(
			getStratagemOptions(createSide(), [both], "defender", "ranged"),
		).toHaveLength(1);
	});

	test("leave out effects for the other type of attack", () => {
		const melee: Effect = { ...plusOneToHit, when: { attack: "melee" } };
		const stratagem = createStratagem({
			attacks: ["ranged", "melee"],
			versions: [
				{
					cp: 1,
					abilities: [{ name: "Fury", side: "attack", effects: [melee] }],
				},
			],
		});

		expect(
			getStratagemOptions(createSide(), [stratagem], "attacker", "ranged"),
		).toEqual([]);
		expect(
			getStratagemOptions(createSide(), [stratagem], "attacker", "melee"),
		).toHaveLength(1);
	});

	test("can be used for either type of attack if a unit is attacked in both ways", () => {
		const list = [
			fire,
			wall,
			createStratagem({ id: "late", turn: "opponent" }),
		];
		const shield: BattleStratagem = { ...wall, version: 0 };
		const parry: Effect = { ...minusOneToWound, when: { attack: "melee" } };
		const counter = createStratagem({
			id: "counter",
			attacks: ["melee"],
			versions: [
				{
					cp: 1,
					abilities: [{ name: "Counter", side: "defence", effects: [parry] }],
				},
			],
		});

		expect(list.map((stratagem) => canUse(stratagem, "defender"))).toEqual([
			false,
			true,
			true,
		]);
		expect(
			getStratagemOptions(createSide(), [...list, counter], "defender").map(
				({ stratagem, abilities }) => [stratagem.id, abilities[0]?.effects],
			),
		).toEqual([
			["wall", [minusOneToWound]],
			["counter", [parry]],
		]);
		expect(isUsed(shield, "defender")).toBe(true);
		expect(isUsed({ ...counter, version: 0 }, "defender")).toBe(true);
		expect(isUsed({ ...fire, version: 0 }, "defender")).toBe(false);
	});

	test("are only used for the attacks that they change", () => {
		const used: BattleStratagem = { ...fire, version: 0 };

		expect(isUsed(used, "attacker", "ranged")).toBe(true);
		expect(isUsed(used, "attacker", "melee")).toBe(false);
		expect(isUsed(used, "defender", "ranged")).toBe(false);
		expect(isUsed(null, "attacker", "ranged")).toBe(false);
	});
});

describe("fights", () => {
	test("include the stratagems that each side uses", () => {
		const fight = getFight({
			attacker: createSide(),
			defender: createSide(),
			attackType: "ranged",
			situation: NO_SITUATION,
			stratagems: {
				attacker: { ...fire, version: 0 },
				defender: { ...wall, version: 0 },
			},
			detachments: NO_DETACHMENTS,
		});

		expect(fight?.attack.weapons[0]?.effects).toEqual([plusOneToHit]);
		expect(fight?.target.effects).toEqual([minusOneToWound]);
	});

	test.each([
		["melee", true],
		["ranged", false],
	] as const)(
		"come after a charge if the attacker's stratagem does: %s %s",
		(attackType, expected) => {
			const impact = createStratagem({ attacks: ["melee"], charged: true });
			const getCharged = (stratagems: Battle["stratagems"]) =>
				getFight({
					attacker: createSide(),
					defender: createSide(),
					attackType,
					situation: NO_SITUATION,
					stratagems,
					detachments: NO_DETACHMENTS,
				})?.attack.situation.charged;
			const used = { ...impact, version: 0 };

			expect(getCharged({ attacker: used, defender: null })).toBe(expected);
			expect(getCharged({ attacker: null, defender: used })).toBe(false);
		},
	);

	test("tell whether the unit that uses them is engaged", () => {
		const getImpliedBy = (engaged?: boolean) =>
			getImplied(
				{
					...createStratagem(engaged === undefined ? {} : { engaged }),
					version: 0,
				},
				"ranged",
			);

		expect(getImpliedBy()).toEqual({});
		expect(getImpliedBy(true)).toEqual({ attackerEngaged: true });
		expect(getImpliedBy(false)).toEqual({
			attackerEngaged: false,
			targetEngaged: false,
		});
	});

	test("only use the effects for the side of the unit", () => {
		const unit = addStratagem(
			createSide(),
			{ ...wall, version: 0 },
			"attacker",
			"ranged",
		);
		expect(unit.abilities).toEqual([]);
	});
});

describe("saved stratagems", () => {
	const used: BattleStratagem = { ...fire, version: 0 };

	test("stay the same if nothing changed", () => {
		expect(refreshStratagem(used, [fire, wall], createSide())).toBe(used);
	});

	test("get the latest rules", () => {
		const latest = createStratagem({ name: "Storm of Fury" });
		expect(refreshStratagem(used, [latest], createSide())).toEqual({
			...latest,
			version: 0,
		});
	});

	test("are left out if the unit can't use them", () => {
		expect(refreshStratagem(used, [wall], createSide())).toBeNull();
	});

	test("keep a version that the stratagem still has", () => {
		const stronger: BattleStratagem = { ...fire, version: 3 };
		expect(refreshStratagem(stronger, [fire], createSide())).toEqual({
			...fire,
			version: 0,
		});
	});
});
