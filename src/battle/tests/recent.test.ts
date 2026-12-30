import { describe, expect, test } from "@jest/globals";
import type { Detachment, Stratagem, Unit } from "@/catalogue/types";
import { setAttacks } from "../attackers";
import { EXAMPLE_IDS } from "../example";
import {
	leaveOutFighting,
	listGone,
	NO_RECENT,
	parseRecent,
	type RecentUnits,
	rebuildRecent,
	remember,
} from "../recent";
import { addSavedFight, type SavedFight } from "../saved";
import { describeFight } from "../share";
import { EMPTY_BATTLE, getSide } from "../sides";
import { NO_SITUATION } from "../simulation";
import type { Battle, BattleUnit, BattleWeapon, Side } from "../types";
import {
	attachUnit,
	createCustomUnit,
	createUnit,
	detachUnit,
	getUnitName,
	setModelCount,
} from "../unit";
import { createLeader, createSquad } from "./fixtures";

const squad = createSquad();
const leader = createLeader();
const raiders = createSquad({ id: "raiders", name: "Raiders" });
const enemy = createSquad({ id: "enemy", name: "Enemy" });
const others = Array.from({ length: 10 }, (_, index) =>
	createSquad({ id: `other-${index}`, name: `Other ${index}` }),
);
const detachment: Detachment = {
	id: "gladius",
	name: "Gladius",
	army: "Faction",
	abilities: [],
	enhancements: [],
};
/** Every army can use it. */
const wrath: Stratagem = {
	id: "wrath",
	name: "Wrath",
	turn: "either",
	attacks: ["ranged", "melee"],
	versions: [
		{
			cp: 1,
			abilities: [
				{
					name: "Wrath",
					side: "attack",
					effects: [{ type: "hitRoll", value: 1 }],
				},
			],
		},
	],
};
const rules = {
	datasheets: byId([squad, leader, raiders, enemy, ...others]),
	stratagems: byId([wrath]),
	detachments: byId([detachment]),
};

function byId<T extends { id: string }>(items: T[]): ReadonlyMap<string, T> {
	return new Map(items.map((item) => [item.id, item]));
}

/** A fight between two units, which can be set up already. */
function fight(
	attacker: Unit | BattleUnit | null,
	defender: Unit | BattleUnit | null = enemy,
): Battle {
	const create = (unit: Unit | BattleUnit | null) =>
		unit && "parts" in unit ? unit : unit && createUnit(unit, unit.faction);
	return {
		...EMPTY_BATTLE,
		attacker: create(attacker),
		defender: create(defender),
	};
}

/** A fight of several units against the same one. */
function fightTogether(...attackers: (Unit | undefined)[]): Battle {
	const attacks = attackers.flatMap((unit) => (unit ? [fight(unit)] : []));
	return setAttacks(fight(null), attacks);
}

/** What the app remembers after a player went from one fight to the next. */
function play(first: Battle, ...next: Battle[]): RecentUnits {
	let before = first;
	let recent = NO_RECENT;
	for (const battle of next) {
		recent = remember(recent, listGone(before, battle), rules);
		before = battle;
	}
	return recent;
}

function getNames(recent: RecentUnits, side: Side): string[] {
	return rebuildRecent(recent[side], side, rules).map(({ unit }) =>
		getUnitName(unit),
	);
}

describe("The units that a player used", () => {
	test("are remembered on their side once they leave a fight", () => {
		const recent = play(fight(squad), fight(raiders));
		expect(getNames(recent, "attacker")).toEqual(["Squad"]);
		expect(getNames(recent, "defender")).toEqual([]);

		const all = play(fight(squad), EMPTY_BATTLE);
		expect(getNames(all, "attacker")).toEqual(["Squad"]);
		expect(getNames(all, "defender")).toEqual(["Enemy"]);
	});

	test("come back as they were, with the detachments of their army and nothing else of the fight", () => {
		let attacker = attachUnit(createUnit(squad, squad.faction), leader);
		const [trooper] = attacker.models;
		if (trooper) attacker = setModelCount(attacker, trooper, 8);
		const battle: Battle = {
			...fight(attacker),
			attackType: "melee",
			situation: { ...NO_SITUATION, cover: true },
			detachments: { attacker: [detachment], defender: [] },
		};
		const recent = play(battle, fight(raiders));

		expect(rebuildRecent(recent.attacker, "attacker", rules)).toEqual([
			{
				key: "squad",
				unit: JSON.parse(JSON.stringify(attacker)),
				detachments: [detachment],
			},
		]);
		expect(recent.attacker[0]?.fight.u).toEqual([["squad", "leader"], null]);
	});

	test("are still there after a character joins or leaves them", () => {
		const alone = createUnit(squad, squad.faction);
		const led = attachUnit(alone, leader);
		const left = detachUnit(led, "leader");

		expect(play(fight(alone), fight(led), fight(left))).toEqual(NO_RECENT);
	});

	test("aren't remembered without an opponent, nor are those of the example", () => {
		const attacker = createSquad({ id: EXAMPLE_IDS.attacker });
		const defender = createSquad({ id: EXAMPLE_IDS.defender });

		expect(play(fight(squad, null), fight(raiders, null))).toEqual(NO_RECENT);
		expect(play(fight(attacker, defender), fight(raiders))).toEqual(NO_RECENT);
	});

	test("are remembered in their order if several attackers leave", () => {
		const recent = play(
			fightTogether(squad, raiders, ...others.slice(0, 2)),
			fightTogether(others[2], raiders),
		);

		expect(getNames(recent, "attacker")).toEqual([
			"Squad",
			"Other 0",
			"Other 1",
		]);
	});

	test("are listed once each, the last one first, and no more than eight", () => {
		const recent = play(
			fight(squad),
			fight(raiders),
			fight(squad),
			...others.map((unit) => fight(unit)),
		);
		expect(getNames(recent, "attacker")).toEqual(
			[8, 7, 6, 5, 4, 3, 2, 1].map((index) => `Other ${index}`),
		);

		const again = play(
			fight(squad),
			fight(raiders),
			fight(squad),
			fight(raiders),
			EMPTY_BATTLE,
		);
		expect(getNames(again, "attacker")).toEqual(["Raiders", "Squad"]);
	});

	test("don't include those in the fight, on the side that they're on", () => {
		const recent = play(fight(squad), fight(raiders, squad), EMPTY_BATTLE);
		const left = leaveOutFighting(recent, fightTogether(others[0], raiders));

		expect(getNames(left, "attacker")).toEqual(["Squad"]);
		expect(getNames(left, "defender")).toEqual(["Squad"]);
	});

	test("go by their names if they're custom ones", () => {
		const recent = play(
			fight(createCustomUnit("Tank")),
			fight(squad),
			fight(createCustomUnit("Gun line")),
			EMPTY_BATTLE,
		);
		expect(getNames(recent, "attacker")).toEqual(["Gun line", "Squad", "Tank"]);
	});

	test("get what their datasheets have now, not what they had in the fight", () => {
		const updated = createSquad({
			abilities: [
				{
					name: "Fury",
					side: "attack",
					effects: [{ type: "hitRoll", value: 1 }],
				},
			],
		});
		const today = { ...rules, datasheets: byId([updated, raiders, enemy]) };
		const gone = listGone(fight(squad), fight(raiders));
		const recent = remember(NO_RECENT, gone, today);
		const [remembered] = rebuildRecent(recent.attacker, "attacker", today);

		expect(remembered?.unit).toEqual(
			JSON.parse(JSON.stringify(createUnit(updated, updated.faction))),
		);
	});

	test("are remembered from fights of older versions, which didn't have everything", () => {
		const { attacker, defender, attackType } = fight(squad);
		const old = {
			attacker,
			defender,
			attackType,
			situation: { cover: true, engaged: true },
		} as unknown as Battle;

		const recent = play(old, EMPTY_BATTLE);
		expect(getNames(recent, "attacker")).toEqual(["Squad"]);
		expect(getNames(recent, "defender")).toEqual(["Enemy"]);
	});

	test("are left out once their datasheets are gone", () => {
		const recent = play(fight(squad), fight(raiders), EMPTY_BATTLE);
		const datasheets = byId([raiders]);

		expect(
			rebuildRecent(recent.attacker, "attacker", { ...rules, datasheets }).map(
				({ key }) => key,
			),
		).toEqual(["raiders"]);
	});

	test("are read as the browser kept them, without anything else", () => {
		const gone = listGone(fight(squad), EMPTY_BATTLE, {
			attacker: "saved",
			defender: null,
		});
		const recent = remember(NO_RECENT, gone, rules);
		const [unit] = recent.attacker;

		expect(unit?.lastSaved).toBe("saved");
		expect(parseRecent(JSON.parse(JSON.stringify(recent)))).toEqual(recent);
		expect(
			parseRecent({
				attacker: [
					null,
					"squad",
					{ ...unit, key: 1 },
					{ ...unit, lastSaved: null },
					{ key: "squad" },
					{ key: "squad", fight: { v: 1 } },
					unit,
				],
				defender: "enemy",
			}),
		).toEqual({ attacker: [unit], defender: [] });
		for (const broken of [null, undefined, 7, []]) {
			expect(parseRecent(broken)).toEqual(NO_RECENT);
		}
	});
});

describe("A unit that the player saved", () => {
	/** Saves one side of a fight. */
	function save(name: string, battle: Battle, side: Side): SavedFight {
		const { datasheets, stratagems, detachments } = rules;
		const described = describeFight(
			getSide(battle, side),
			datasheets,
			stratagems,
			detachments,
		);
		const [saved] = addSavedFight([], name, described);
		if (!saved) throw new Error("Nothing was saved.");
		return saved;
	}

	interface Finding {
		side?: Side;
		saved: SavedFight[];
		/** The one that was last on show on the side. */
		last?: SavedFight;
		today?: typeof rules;
	}

	/** Finds out what a unit that leaves a fight was saved as, or that it isn't a saved one. */
	function findName(
		battle: Battle,
		{ side = "attacker", saved, last, today = rules }: Finding,
	): string | undefined {
		const lastSaved = {
			attacker: null,
			defender: null,
			[side]: last?.id ?? null,
		};
		const recent = remember(
			NO_RECENT,
			listGone(battle, EMPTY_BATTLE, lastSaved),
			today,
		);
		const [unit] = rebuildRecent(recent[side], side, today, saved);
		if (!unit) throw new Error("There's no unit.");
		return unit.saved?.name;
	}

	const plain = fight(squad);
	/** The same units with everything else that the player can choose for either of them. */
	const thorough: Battle = {
		...plain,
		attackType: "melee",
		situation: { ...NO_SITUATION, charged: true, cover: true },
		stratagems: { attacker: { ...wrath, version: 0 }, defender: null },
	};

	test("is found on the side that it was saved for", () => {
		const battle = fight(attachUnit(createUnit(squad), leader), raiders);
		const saved = [
			save("Big lads", battle, "attacker"),
			save("The wall", battle, "defender"),
		];
		const recent = play(battle, fight(raiders, squad), EMPTY_BATTLE);
		const list = (side: Side) =>
			rebuildRecent(recent[side], side, rules, saved).map((unit) => [
				unit.key,
				unit.saved,
			]);

		expect(list("attacker")).toEqual([
			["raiders", undefined],
			["squad", saved[0]],
		]);
		expect(list("defender")).toEqual([
			["squad", undefined],
			["raiders", saved[1]],
		]);
	});

	test.each(["attacker", "defender"] as const)(
		"stays the same %s with another stratagem and so on, but only if it was on show",
		(side) => {
			const [mine, other] = [
				save("Mine", thorough, side),
				save("Other", fight(raiders, raiders), side),
			];
			const saved = [other, mine];

			expect(findName(thorough, { side, saved })).toBe("Mine");
			expect(findName(plain, { side, saved, last: mine })).toBe("Mine");
			expect(findName(plain, { side, saved })).toBe(undefined);
			expect(findName(plain, { side, saved, last: other })).toBe(undefined);
		},
	);

	test.each<[string, Partial<Battle>]>([
		["type of attack", { attackType: "melee" }],
		["situation", { situation: thorough.situation }],
		["stratagem", { stratagems: thorough.stratagems }],
	])("isn't the one with another %s, if that wasn't on show", (_, other) => {
		const saved = [save("Mine", { ...plain, ...other }, "attacker")];

		expect(findName({ ...plain, ...other }, { saved })).toBe("Mine");
		expect(findName(plain, { saved })).toBe(undefined);
	});

	test("is another one once the player changed it, or its detachments", () => {
		const mine = save("Mine", plain, "attacker");
		const find = (battle: Battle) =>
			findName(battle, { saved: [mine], last: mine });
		const unit = createUnit(squad, squad.faction);
		const [trooper] = unit.models;
		const changed = trooper ? setModelCount(unit, trooper, 6) : unit;
		const detachments = { attacker: [detachment], defender: [] };

		expect(find(plain)).toBe("Mine");
		expect(find(fight(changed))).toBe(undefined);
		expect(find(fight(attachUnit(unit, leader)))).toBe(undefined);
		expect(find({ ...plain, detachments })).toBe(undefined);
	});

	test("is the one that fits best if the player saved it more than once", () => {
		const shooting = save("Shooting", plain, "attacker");
		const fighting = save("Fighting", thorough, "attacker");
		const again = save("Shooting again", plain, "attacker");
		const saved = [shooting, fighting, again];
		const charging = { ...thorough, stratagems: plain.stratagems };

		expect(findName(thorough, { saved, last: shooting })).toBe("Fighting");
		expect(findName(charging, { saved, last: shooting })).toBe("Shooting");
		expect(findName(charging, { saved, last: fighting })).toBe("Fighting");
		// Of those that are the same, the newest comes first.
		expect(findName(plain, { saved })).toBe("Shooting");
	});

	test("is found as the account gives it back", () => {
		const unit = createUnit(squad, squad.faction);
		const weapons = unit.weapons.map(
			(weapon): BattleWeapon => ({
				...weapon,
				effects: [{ type: "hitRoll", value: 1 }],
			}),
		);
		const battle = fight({ ...unit, weapons });
		const mine = save("Mine", battle, "attacker");
		// Databases have an order of their own for the keys.
		const reordered = JSON.parse(JSON.stringify(mine.fight), (_, value) =>
			value && typeof value === "object" && !Array.isArray(value)
				? Object.fromEntries(Object.entries(value).reverse())
				: value,
		);
		const saved = [{ ...mine, fight: reordered }];

		expect(JSON.stringify(reordered)).toContain('{"value":1,"type":"hitRoll"}');
		expect(findName(battle, { saved })).toBe("Mine");
		expect(
			findName({ ...battle, attackType: "melee" }, { saved, last: mine }),
		).toBe("Mine");
	});

	test("is found after its datasheet changed, with what that allows now", () => {
		const unit = createUnit(squad, squad.faction);
		const [trooper] = unit.models;
		const battle = fight(trooper ? setModelCount(unit, trooper, 10) : unit);
		const mine = save("Mine", battle, "attacker");
		const smaller = createSquad({
			models: squad.models.map((model) => ({ ...model, maxCount: 8 })),
		});
		const today = { ...rules, datasheets: byId([smaller, enemy]) };

		expect(findName(battle, { saved: [mine], last: mine, today })).toBe("Mine");
	});

	test("is no longer one once it was deleted, or can't be opened anymore", () => {
		const mine = save("Mine", plain, "attacker");
		const broken = { ...mine, fight: { ...mine.fight, x: { attacker: 7 } } };

		expect(findName(plain, { saved: [], last: mine })).toBe(undefined);
		expect(findName(plain, { saved: [broken], last: broken })).toBe(undefined);
	});
});
