import { describe, expect, test } from "@jest/globals";
import type {
	ArmyRule,
	Detachment,
	Stratagem,
	UnitAbility,
} from "@/catalogue/types";
import {
	addAttack,
	changeAttack,
	copyAttack,
	createAttack,
	describeAttacker,
	describeTypes,
	getAttackerKeys,
	getAttackerNames,
	getAttackers,
	getAttackersPoints,
	getAttacks,
	getGuards,
	getOwnLosses,
	getTakenStratagems,
	getTargetSituation,
	listCopyable,
	nameAttackers,
	organiseAttackers,
	replaceAttack,
	setAttacks,
} from "../attackers";
import { EMPTY_BATTLE, getSide } from "../sides";
import { getFight, NO_SITUATION } from "../simulation";
import type { Battle, BattleStratagem, BattleUnit } from "../types";
import { attachUnit, createCustomUnit, createUnit } from "../unit";
import { createLeader, createSquad, createWeapon } from "./fixtures";

const oath: ArmyRule = {
	id: "oath",
	name: "Oath",
	abilities: [
		{
			name: "Oath",
			side: "attack",
			effects: [{ type: "rerollHits", value: "failed" }],
			optional: true,
		},
	],
};
const squad = createUnit(createSquad({ armyRules: [oath] }));
const raiders = createUnit(
	createSquad({ id: "raiders", name: "Raiders", armyRules: [oath] }),
);
const blades = createUnit(
	createSquad({
		id: "blades",
		name: "Blades",
		weapons: [createWeapon({ name: "Blade", type: "melee" })],
	}),
);
const enemy = createUnit(createSquad({ id: "enemy", name: "Enemy" }));
const tank = createUnit(
	createSquad({ id: "tank", name: "Tank", keywords: ["VEHICLE"] }),
);

function createBattle(battle: Partial<Battle> = {}): Battle {
	return { ...EMPTY_BATTLE, attacker: squad, defender: enemy, ...battle };
}

function createStratagem(
	ability: Partial<UnitAbility>,
	stratagem: Partial<Stratagem> = {},
): BattleStratagem {
	return {
		id: "stratagem",
		name: "Stratagem",
		turn: "either",
		attacks: ["ranged", "melee"],
		versions: [
			{
				cp: 1,
				abilities: [{ name: "It", side: "attack", effects: [], ...ability }],
			},
		],
		version: 0,
		...stratagem,
	};
}

function createDetachment(id: string): Detachment {
	return {
		id,
		name: id,
		army: "Faction",
		abilities: [
			{
				name: id,
				side: "attack",
				effects: [{ type: "hitRoll", value: 1 }],
				optional: true,
			},
		],
		enhancements: [],
	};
}

/** The names of the attackers with the types of their attacks, such as "Squad ranged". */
const summarise = (attacks: Battle[]) =>
	attacks.map(
		({ attacker, attackType }) => `${attacker?.parts[0]?.name} ${attackType}`,
	);

describe("a fight with several attackers", () => {
	const battle = createBattle({
		situation: { ...NO_SITUATION, halfRange: true, cover: true },
		others: [
			getSide(
				createBattle({
					attacker: raiders,
					attackType: "melee",
					situation: { ...NO_SITUATION, charged: true },
				}),
				"attacker",
			),
		],
	});

	test("is the fight of each one against the same target", () => {
		const [first, second, ...more] = getAttacks(battle);

		expect(more).toEqual([]);
		expect(first).toEqual({
			...EMPTY_BATTLE,
			attacker: squad,
			defender: enemy,
			situation: { ...NO_SITUATION, halfRange: true, cover: true },
		});
		expect(second).toEqual({
			...EMPTY_BATTLE,
			attacker: raiders,
			defender: enemy,
			attackType: "melee",
			situation: { ...NO_SITUATION, charged: true, cover: true },
		});
	});

	test("is put together again from the fights, in any order", () => {
		const attacks = getAttacks(battle);
		expect(setAttacks(battle, attacks)).toEqual(battle);

		const turned = setAttacks(battle, [...attacks].reverse());
		expect(summarise(getAttacks(turned))).toEqual([
			"Raiders melee",
			"Squad ranged",
		]);
		expect(getSide(turned, "defender")).toEqual(getSide(battle, "defender"));
	});

	test("is an ordinary one once there's just one attacker left", () => {
		const alone = setAttacks(battle, getAttacks(battle).slice(1));

		expect("others" in alone).toBe(false);
		expect(getAttacks(alone)[0]).toBe(alone);
		expect(alone.attacker).toBe(raiders);
		expect(setAttacks(battle, [])).toBe(battle);
	});
});

describe("the order of the attacks", () => {
	const shooting = createBattle();
	const fighting = createBattle({ attacker: blades, attackType: "melee" });
	const raid = createBattle({ attacker: raiders });

	test("puts a unit that shoots before the ones that fight", () => {
		const added = addAttack([shooting, fighting], raid);
		expect(summarise(added.attacks)).toEqual([
			"Squad ranged",
			"Raiders ranged",
			"Blades melee",
		]);
		expect(added.index).toBe(1);

		expect(addAttack([shooting], raid).index).toBe(1);
		expect(addAttack([fighting, shooting], fighting).index).toBe(2);
	});

	test("changes when a unit fights instead of shooting, only as far as it has to", () => {
		const attacks = [shooting, raid, fighting];
		const melee = changeAttack(attacks, 0, {
			...shooting,
			attackType: "melee",
		});
		expect(summarise(melee.attacks)).toEqual([
			"Raiders ranged",
			"Squad melee",
			"Blades melee",
		]);
		expect(melee.index).toBe(1);

		const ranged = changeAttack(melee.attacks, 2, {
			...fighting,
			attackType: "ranged",
		});
		expect(summarise(ranged.attacks)).toEqual([
			"Raiders ranged",
			"Blades ranged",
			"Squad melee",
		]);
		expect(ranged.index).toBe(1);
	});

	test("stays as the player dragged it while anything else changes", () => {
		const dragged = [fighting, shooting];
		const changed = changeAttack(dragged, 0, {
			...fighting,
			situation: { ...NO_SITUATION, charged: true },
		});

		expect(summarise(changed.attacks)).toEqual([
			"Blades melee",
			"Squad ranged",
		]);
		expect(changed.attacks[0]?.situation.charged).toBe(true);
		expect(changed.index).toBe(0);
	});
});

describe("another attacker", () => {
	const gladius = createDetachment("gladius");
	const beside = createBattle({
		attacker: { ...squad, switched: { oath: { 0: true }, other: { 0: true } } },
		situation: { ...NO_SITUATION, halfRange: true, cover: true },
		stratagems: { attacker: createStratagem({}), defender: null },
		detachments: { attacker: [gladius], defender: [] },
	});

	test("is in the same army, with the same rules, but starts without the rest", () => {
		const added = createAttack(raiders, beside);

		expect(added.attacker).toEqual({
			...raiders,
			switched: { oath: { 0: true } },
		});
		expect(added.detachments.attacker).toEqual([gladius]);
		expect(added.stratagems.attacker).toBeNull();
		expect(added.situation).toEqual({ ...NO_SITUATION, cover: true });
		expect(added.defender).toBe(enemy);
		expect(createAttack(blades, beside).attacker).toEqual(blades);
	});

	test("attacks in the way that it's better at", () => {
		expect(createAttack(raiders, beside).attackType).toBe("ranged");
		expect(createAttack(blades, beside).attackType).toBe("melee");
	});

	test("can be the same one again, without its stratagem", () => {
		expect(copyAttack(beside)).toEqual({
			...beside,
			stratagems: { attacker: null, defender: null },
		});
	});

	test("can be any of those that are there, of which equal ones are one choice", () => {
		const shooting = createBattle();
		const fighting = createBattle({ attackType: "melee" });
		const led = createBattle({ attacker: attachUnit(squad, createLeader()) });

		expect(listCopyable([shooting, shooting, led, fighting])).toEqual([
			{ name: "Squad", attack: shooting },
			{ name: "Squad + Leader", attack: led },
		]);

		const other = { ...fighting, attacker: { ...squad, army: "Other" } };
		expect(listCopyable([shooting, other]).map(({ name }) => name)).toEqual([
			"Squad, shooting",
			"Squad, fighting",
		]);
	});

	test("does without the stratagem that another one uses in the same phase", () => {
		const bonus = createStratagem({ effects: [{ type: "hitRoll", value: 1 }] });
		const using = (attacker: BattleStratagem, battle: Partial<Battle> = {}) =>
			createBattle({ ...battle, stratagems: { attacker, defender: null } });
		const add = (added: Battle) => {
			const { attacks, index } = addAttack([using(bonus)], added);
			return attacks[index]?.stratagems.attacker;
		};

		expect(add(using(bonus, { attacker: raiders }))).toBeNull();
		expect(add(using(bonus, { attackType: "melee" }))).toBe(bonus);
		const other = { ...bonus, id: "other" };
		expect(add(using(other))).toBe(other);

		// In the place of the one that uses it, it's free again.
		const replace = (place: number) => {
			const added = using(bonus, { attacker: raiders });
			const { attacks, index } = replaceAttack(
				[using(bonus), createBattle()],
				place,
				added,
			);
			expect(attacks).toHaveLength(2);
			expect(attacks[index]?.attacker).toBe(raiders);
			return attacks[index]?.stratagems.attacker;
		};
		expect(replace(1)).toBeNull();
		expect(replace(0)).toBe(bonus);
	});
});

describe("the detachments of the attackers", () => {
	const gladius = createDetachment("gladius");
	const anvil = createDetachment("anvil");
	const getIds = (attacks: Battle[]) =>
		attacks.map(({ detachments }) => detachments.attacker.map(({ id }) => id));
	const organised = (attacker: Battle["detachments"]["attacker"]) =>
		createBattle({ detachments: { attacker, defender: [] } });

	test("change for every unit of the same army", () => {
		const attacks = [organised([]), organised([]), organised([anvil])];

		expect(getIds(organiseAttackers(attacks, 0, [gladius]))).toEqual([
			["gladius"],
			["gladius"],
			["anvil"],
		]);
	});

	test("keep what the player switched for each unit", () => {
		const switched = { ...gladius, switched: { 0: true } };
		const attacks = [organised([gladius]), organised([gladius])];

		const [first, second] = organiseAttackers(attacks, 0, [switched]);
		expect(first?.detachments.attacker).toEqual([switched]);
		expect(second).toBe(attacks[1]);

		const [, kept] = organiseAttackers(
			[organised([gladius]), organised([switched])],
			0,
			[gladius, anvil],
		);
		expect(kept?.detachments.attacker).toEqual([switched, anvil]);
	});

	test("take away the stratagems of other detachments", () => {
		const own = createStratagem({}, { detachment: "gladius" });
		const core = createStratagem({}, { id: "core" });
		const attacks = [own, core].map((attacker) => ({
			...organised([gladius]),
			stratagems: { attacker, defender: null },
		}));

		const changed = organiseAttackers(attacks, 1, [anvil]);
		expect(changed.map(({ stratagems }) => stratagems.attacker)).toEqual([
			null,
			core,
		]);
	});
});

test("a stratagem can only be used for one unit in each phase", () => {
	const bonus = createStratagem({ effects: [{ type: "hitRoll", value: 1 }] });
	const shooting = createStratagem(
		{ effects: [{ type: "hitRoll", value: 1 }] },
		{ id: "volley", attacks: ["ranged"] },
	);
	const using = (attacker: BattleStratagem | null, battle: Partial<Battle>) =>
		createBattle({ ...battle, stratagems: { attacker, defender: null } });
	const attacks = [
		using(bonus, { attacker: raiders }),
		using(null, {}),
		using(bonus, { attackType: "melee" }),
		// It isn't used while the unit fights.
		using(shooting, { attacker: blades, attackType: "melee" }),
		using(null, { attacker: blades, attackType: "melee" }),
	];

	expect([...getTakenStratagems(attacks, 0)]).toEqual([]);
	expect([...getTakenStratagems(attacks, 1)]).toEqual([
		["stratagem", "Raiders"],
	]);
	expect([...getTakenStratagems(attacks, 4)]).toEqual([
		["stratagem", "Squad, fighting"],
	]);
});

describe("the names of the attackers", () => {
	const shooting = createBattle();
	const fighting = createBattle({ attackType: "melee" });
	const raid = createBattle({ attacker: raiders });
	const led = createBattle({ attacker: attachUnit(squad, createLeader()) });

	test("are told apart only if they have to be", () => {
		expect(getAttackerNames([shooting, raid, led])).toEqual([
			"Squad",
			"Raiders",
			"Squad + Leader",
		]);
		expect(getAttackerNames([shooting, raid, fighting])).toEqual([
			"Squad, shooting",
			"Raiders",
			"Squad, fighting",
		]);
		expect(getAttackerNames([shooting, raid, fighting], false)).toEqual([
			"Squad",
			"Raiders",
			"Squad",
		]);
		expect(getAttackerNames([shooting, shooting, fighting], false)).toEqual([
			"Squad 1",
			"Squad 2",
			"Squad 3",
		]);
	});

	test("are put together, with a unit that shoots and then fights just once", () => {
		expect(nameAttackers([shooting])).toBe("Squad");
		expect(nameAttackers([shooting, raid, fighting])).toBe("Squad, Raiders");
		expect(nameAttackers([shooting, raid, shooting, fighting])).toBe(
			"2× Squad, Raiders",
		);
		expect(nameAttackers([EMPTY_BATTLE])).toBe("");
	});

	test("count the points of each unit once too", () => {
		expect(getAttackersPoints([shooting, raid, fighting])).toBe(160);
		expect(getAttackersPoints([shooting, shooting, fighting])).toBe(160);
		expect(
			getAttackersPoints([
				shooting,
				createBattle({ attacker: createCustomUnit("Gun line") }),
			]),
		).toBeNull();
	});

	test("have keys that stay the same in any order, and are numbers for those that are alike", () => {
		const attacks = [shooting, raid, led, fighting];
		const keys = getAttackerKeys(attacks);

		expect(new Set(keys).size).toBe(4);
		expect(getAttackerKeys([...attacks].reverse())).toEqual(
			[...keys].reverse(),
		);
		const [first, second] = getAttackerKeys([shooting, shooting]);
		expect(first).toBe(keys[0]);
		expect(second).not.toBe(first);
	});

	test("go with what each unit does and costs", () => {
		const custom = createBattle({ attacker: createCustomUnit("Gun line") });

		expect(describeAttacker(shooting)).toBe("Shooting · 80 points");
		expect(describeAttacker(fighting)).toBe("Fighting · 80 points");
		expect(describeAttacker(custom)).toBe("Shooting");
	});

	test("go with what the units do", () => {
		expect(describeTypes([shooting, raid])).toBe("Shooting");
		expect(describeTypes([fighting])).toBe("Fighting");
		expect(describeTypes([fighting, raid])).toBe("Shooting and fighting");
	});
});

describe("what's simulated for several attackers", () => {
	const contempt = createStratagem(
		{ side: "defence", effects: [{ type: "save", value: 1 }] },
		{ id: "contempt", attacks: ["ranged"], turn: "opponent", againstOne: true },
	);
	const guarded: Battle["stratagems"] = { attacker: null, defender: contempt };
	const unarmed = createUnit(createSquad({ weapons: [] }));

	test("is the fight of each one, or nothing for one that can't attack", () => {
		const attacks = [createBattle(), createBattle({ attacker: unarmed })];

		expect(getAttackers(attacks)).toEqual([
			{ fight: getFight(createBattle()) },
			null,
		]);
	});

	test("tells apart what the defender can only use against one of them", () => {
		const attacks = [
			createBattle({ stratagems: guarded }),
			createBattle({ stratagems: guarded, attackType: "melee" }),
		];
		const [shooting, fighting] = getAttackers(attacks);

		expect(shooting?.fight.target.effects).toEqual([
			{ type: "save", value: 1 },
		]);
		expect(shooting?.unguarded?.target.effects).toEqual([]);
		expect(shooting?.unguarded?.attack).toEqual(shooting?.fight.attack);
		// The stratagem does nothing against units that fight.
		expect(fighting).toEqual({
			fight: getFight(createBattle({ attackType: "melee" })),
		});
	});

	test("says whom the defender used it against, if there was a choice", () => {
		const shooting = createBattle({ stratagems: guarded });
		const fighting = createBattle({
			stratagems: guarded,
			attackType: "melee",
		});
		const helpless = createBattle({ stratagems: guarded, attacker: unarmed });
		const list = (attacks: Battle[], guarded: number[]) => [
			...getGuards(attacks, attacks.map(getFight), guarded),
		];

		expect(list([shooting, shooting], [1])).toEqual([[1, "Stratagem"]]);
		expect(list([shooting, fighting], [0])).toEqual([]);
		expect(list([helpless, shooting], [1])).toEqual([]);
		expect(list([createBattle(), createBattle()], [])).toEqual([]);
	});

	test("has a stratagem against every attack in all of them", () => {
		const { againstOne: _, ...always } = contempt;
		const stratagems = { attacker: null, defender: always };
		const [first] = getAttackers([createBattle({ stratagems })]);

		expect(first?.unguarded).toBeUndefined();
		expect(first?.fight.target.effects).toHaveLength(1);
	});
});

test("the attackers lose wounds to their own weapons, as far as they get to attack", () => {
	const plasma = createWeapon({
		name: "Plasma gun",
		profiles: [
			{
				attacks: "1",
				skill: 3,
				strength: 8,
				ap: 3,
				damage: "2",
				keywords: ["HAZARDOUS"],
			},
		],
	});
	const gunners = createUnit(createSquad({ weapons: [plasma] }));
	const getReady = (unit: BattleUnit, chance: number) => ({
		unit,
		weapons: getFight(createBattle({ attacker: unit }))?.attack.weapons ?? [],
		chance,
	});
	const first = getOwnLosses([getReady(gunners, 1)]).get("Hazardous") ?? 0;

	expect(first).toBeGreaterThan(0);
	expect(
		getOwnLosses([
			getReady(gunners, 1),
			getReady(squad, 1),
			getReady(gunners, 0.5),
		]).get("Hazardous"),
	).toBeCloseTo(first * 1.5);
	expect(getOwnLosses([getReady(squad, 1)]).size).toBe(0);
});

describe("the situation of the target", () => {
	const engaged = { ...NO_SITUATION, attackerEngaged: true };

	test("only matters to units that shoot", () => {
		const cover = { ...NO_SITUATION, cover: true };
		const fighting = createBattle({ attackType: "melee", situation: cover });

		expect(getTargetSituation([fighting]).options).toEqual([]);
		const mixed = getTargetSituation([
			createBattle({ situation: cover }),
			fighting,
		]);
		expect(mixed.options).toEqual(["cover"]);
		expect(mixed.facts.cover).toBe(true);
	});

	test("can be engaged with others, unless every unit that shoots is engaged with it", () => {
		const far = createBattle({ defender: tank });
		const close = createBattle({ defender: tank, situation: engaged });

		expect(getTargetSituation([far]).options).toEqual([
			"cover",
			"targetEngaged",
		]);
		expect(getTargetSituation([close]).options).toEqual(["cover"]);
		expect(getTargetSituation([close, far]).options).toEqual([
			"cover",
			"targetEngaged",
		]);
	});

	test("is settled by the attackers' stratagems if all of them use one that does", () => {
		const grenades = createStratagem(
			{ effects: [{ type: "hitRoll", value: 1 }] },
			{ engaged: false },
		);
		const situation = { ...NO_SITUATION, targetEngaged: true };
		const free = createBattle({ defender: tank, situation });
		const bound = {
			...free,
			stratagems: { attacker: grenades, defender: null },
		};

		expect(getTargetSituation([bound])).toMatchObject({
			facts: { targetEngaged: false },
			implied: { targetEngaged: false },
		});
		expect(getTargetSituation([bound, free])).toMatchObject({
			facts: { targetEngaged: true },
			implied: {},
		});
	});
});
