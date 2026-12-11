import { describe, expect, test } from "@jest/globals";
import type { Stratagem } from "@/catalogue/types";
import type { Effect } from "@/simulation/effects";
import { NO_DETACHMENTS } from "../detachments";
import { getFight, NO_SITUATION } from "../simulation";
import {
	addStratagem,
	canUse,
	getDetachments,
	getStratagemOptions,
	getUnitStratagems,
	isUsed,
	refreshStratagem,
} from "../stratagems";
import type { BattleStratagem, BattleUnit } from "../types";
import { attachUnit, createUnit } from "../unit";
import { createLeader, createSquad } from "./fixtures";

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
		const attacker = getStratagemOptions(stratagems, "attacker", "ranged");
		const defender = getStratagemOptions(stratagems, "defender", "ranged");

		expect(attacker.map(({ stratagem }) => stratagem.id)).toEqual(["fire"]);
		expect(defender).toEqual([
			{ stratagem: wall, version: 0, cp: 2, effects: [minusOneToWound] },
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

		expect(getStratagemOptions([both], "attacker", "ranged")).toHaveLength(1);
		expect(getStratagemOptions([both], "defender", "ranged")).toHaveLength(1);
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

		expect(getStratagemOptions([stratagem], "attacker", "ranged")).toEqual([]);
		expect(getStratagemOptions([stratagem], "attacker", "melee")).toHaveLength(
			1,
		);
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
		expect(refreshStratagem(used, [fire, wall])).toBe(used);
	});

	test("get the latest rules", () => {
		const latest = createStratagem({ name: "Storm of Fury" });
		expect(refreshStratagem(used, [latest])).toEqual({ ...latest, version: 0 });
	});

	test("are left out if the unit can't use them", () => {
		expect(refreshStratagem(used, [wall])).toBeNull();
	});

	test("keep a version that the stratagem still has", () => {
		const stronger: BattleStratagem = { ...fire, version: 3 };
		expect(refreshStratagem(stronger, [fire])).toEqual({ ...fire, version: 0 });
	});
});
