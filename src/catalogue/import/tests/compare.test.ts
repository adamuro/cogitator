import { describe, expect, test } from "@jest/globals";
import type {
	Ability,
	Catalogue,
	Detachment,
	Stratagem,
	Unit,
} from "../../types";
import { compareRules, type RuleChanges } from "../compare";

const DANCE: Ability = {
	name: "Moon Dance",
	side: "attack",
	effects: [
		{ type: "hitRoll", value: 1 },
		{ type: "woundRoll", value: 1 },
	],
};
const SHIELD: Ability = {
	name: "Moon Shield",
	side: "defence",
	effects: [{ type: "stealth" }],
};
const NOBZ: Unit = {
	id: "1",
	name: "Nobz",
	faction: "Orks",
	armies: ["Orks"],
	points: [],
	keywords: [],
	models: [],
	weapons: [],
	abilities: [],
	leads: [],
	stratagems: [],
};
const MOB: Detachment = {
	id: "a",
	name: "Moon Mob",
	army: "Orks",
	abilities: [],
	enhancements: [],
};
const STRATAGEM: Stratagem = {
	id: "s",
	name: "Moonrise",
	turn: "own",
	attacks: ["ranged"],
	versions: [{ cp: 1, abilities: [DANCE] }],
};
const NOTHING: RuleChanges = { lost: [], changed: [], uncounted: [] };

function compare(
	before: Partial<Catalogue>,
	after: Partial<Catalogue>,
): RuleChanges {
	const empty = { updated: "", units: [], detachments: [], stratagems: [] };
	return compareRules({ ...empty, ...before }, { ...empty, ...after });
}

/** Compares what one unit has. */
const compareUnits = (before: Partial<Unit>, after: Partial<Unit>) =>
	compare(
		{ units: [{ ...NOBZ, ...before }] },
		{ units: [{ ...NOBZ, ...after }] },
	);

describe("a rule of a unit", () => {
	test("is lost if it's only named now, even in other letters", () => {
		expect(
			compareUnits(
				{ abilities: [DANCE] },
				{ name: "NOBZ", uncounted: [{ name: "MOON DANCE", side: "attack" }] },
			),
		).toEqual({
			...NOTHING,
			lost: [{ owner: "Nobz (Orks)", name: "Moon Dance", before: [DANCE] }],
		});
	});

	test("has changed if the datasheet has just got it, or doesn't have it any more", () => {
		const rule = { owner: "Nobz (Orks)", name: "Moon Dance" };
		const nobz = { abilities: [DANCE] };
		expect(compareUnits({}, nobz)).toEqual({
			...NOTHING,
			changed: [{ ...rule, after: [DANCE] }],
		});
		expect(compareUnits(nobz, {})).toEqual({
			...NOTHING,
			changed: [{ ...rule, before: [DANCE] }],
		});
	});

	test("doesn't matter if the unit itself is new or gone", () => {
		const nobz = { units: [{ ...NOBZ, abilities: [DANCE] }] };
		expect(compare({}, nobz)).toEqual(NOTHING);
		expect(compare(nobz, {})).toEqual(NOTHING);
	});

	test("is lost if it has to be switched on now, or if a part of it is gone", () => {
		const part = DANCE.effects.slice(1);
		const optional = { ...DANCE, optional: true };
		for (const [before, after] of [
			[DANCE, optional],
			[DANCE, { ...DANCE, effects: part }],
			[optional, { ...optional, effects: part }],
		] as const) {
			expect(
				compareUnits({ abilities: [before] }, { abilities: [after] }),
			).toMatchObject({
				lost: [{ before: [before], after: [after] }],
				changed: [],
			});
		}
	});

	test.each<[change: string, Partial<Ability>]>([
		["does more", { effects: [...DANCE.effects, ...SHIELD.effects] }],
		["is only for some of the models", { single: true }],
		[
			"does something else",
			{ effects: [{ type: "damage", value: 1 }, ...DANCE.effects.slice(1)] },
		],
	])("has changed if it %s", (_, change) => {
		const now = { ...DANCE, ...change };
		expect(
			compareUnits({ abilities: [DANCE] }, { abilities: [now] }),
		).toMatchObject({ lost: [], changed: [{ before: [DANCE], after: [now] }] });
	});

	test("is the same with another id, in another order or in other letters", () => {
		const attack = { ...DANCE, effects: DANCE.effects.slice(0, 1) };
		const defence = { ...SHIELD, name: DANCE.name };
		expect(
			compareUnits(
				{ abilities: [attack, defence] },
				{
					id: "2",
					name: "NOBZ",
					abilities: [defence, attack].map((ability) => ({
						...ability,
						name: "MOON DANCE",
					})),
				},
			),
		).toEqual(NOTHING);
	});

	test("can be wargear", () => {
		const wargear = {
			name: "Moonstone",
			abilities: [SHIELD],
			limit: { option: 0, takers: { count: 1 }, each: 1, room: 1 },
		};
		expect(
			compareUnits(
				{ wargear: [wargear] },
				{ uncounted: [{ name: "Moonstone", side: "defence" }] },
			),
		).toMatchObject({ lost: [{ name: "Moonstone", before: [SHIELD] }] });
	});
});

test("a rule, an enhancement or a stratagem of a detachment is lost if it's only named now", () => {
	const stratagem = { ...STRATAGEM, detachment: MOB.id };
	const before = {
		...MOB,
		abilities: [DANCE],
		enhancements: [
			{ id: "e", name: "Moonbeam (Psychic)", cost: 10, abilities: [SHIELD] },
		],
	};
	const names = ["Moon Dance", "Moonbeam", "Moonrise"];
	const after = {
		...MOB,
		uncounted: names.map((name) => ({ name, side: "attack" as const })),
	};

	const { lost, ...rest } = compare(
		{ detachments: [before], stratagems: [stratagem] },
		{ detachments: [after] },
	);
	expect(lost.map(({ owner, name }) => `${owner}: ${name}`)).toEqual([
		"Moon Mob (Orks): Moon Dance",
		"Moon Mob (Orks): Moonbeam (Psychic)",
		"Moon Mob (Orks): Moonrise",
	]);
	expect(rest).toEqual({ changed: [], uncounted: [] });
});

describe("what isn't of a single unit or detachment", () => {
	const ARMED: Unit = {
		...NOBZ,
		armyRules: [{ id: "w", name: "Waaagh!", abilities: [DANCE] }],
		dice: "Moon dice",
		weapons: [
			{
				name: "Choppa",
				type: "melee",
				profiles: [
					{
						name: "Choppa",
						attacks: "3",
						skill: 3,
						strength: 4,
						ap: 1,
						damage: "1",
						keywords: ["LETHAL HITS", "MOONLIT"],
					},
				],
				used: [1],
				replaces: [],
			},
		],
	};

	test("is lost once nothing has it, although nothing says that it isn't counted", () => {
		const { lost, ...rest } = compare(
			{ units: [ARMED], stratagems: [STRATAGEM] },
			{ units: [NOBZ] },
		);
		expect(lost.map(({ owner, name }) => `${owner}: ${name}`)).toEqual([
			"Armies: Waaagh!",
			"Armies: Moon dice",
			"Weapons: LETHAL HITS",
			"Core stratagems: Moonrise",
		]);
		expect(rest).toEqual({ changed: [], uncounted: [] });
	});

	test("is still there if some of the units have it", () => {
		const boyz = { ...ARMED, id: "2", name: "Boyz" };
		expect(compare({ units: [ARMED, boyz] }, { units: [NOBZ, boyz] })).toEqual(
			NOTHING,
		);
	});
});

test("rules that aren't counted are only listed if they're new", () => {
	const token = { name: "Moon Token", side: "attack" } as const;
	const uncounted = [token, { ...token, name: "Moonstone" }];

	expect(compareUnits({ uncounted: [token] }, { uncounted }).uncounted).toEqual(
		[{ owner: "Nobz (Orks)", name: "Moonstone" }],
	);
	expect(compare({}, { units: [{ ...NOBZ, uncounted }] }).uncounted).toEqual([
		{ owner: "Nobz (Orks)", name: "Moon Token" },
		{ owner: "Nobz (Orks)", name: "Moonstone" },
	]);
});
