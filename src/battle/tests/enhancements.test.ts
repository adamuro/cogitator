import { describe, expect, test } from "@jest/globals";
import type {
	Detachment,
	Enhancement,
	KeywordGrant,
	UnitAbility,
} from "@/catalogue/types";
import type { Effect } from "@/simulation/effects";
import { simulate } from "@/simulation/simulate";
import { getPartKeywords, switchRule } from "../detachments";
import {
	getEnhancementOptions,
	getEnhancementRules,
	refreshEnhancement,
	setEnhancement,
} from "../enhancements";
import { getPoints, getPointsLost } from "../points";
import { fitBattle } from "../refresh";
import { describeFight, isSharedFight, rebuildFight } from "../share";
import { getFight, NO_SITUATION } from "../simulation";
import type { Battle, BattleUnit } from "../types";
import { attachUnit, createUnit, detachUnit, joinUnit } from "../unit";
import { createLeader, createSquad, createWeapon } from "./fixtures";

const plusOneToHit: Effect = { type: "hitRoll", value: 1 };

function createAbility(ability: Partial<UnitAbility> = {}): UnitAbility {
	return {
		name: "Artificer Blade",
		side: "attack",
		effects: [plusOneToHit],
		single: true,
		...ability,
	};
}

/** An enhancement for one model with the keyword of the army, which only helps that model. */
function createEnhancement(
	enhancement: Partial<Enhancement> = {},
	ability?: Partial<UnitAbility>,
): Enhancement {
	return {
		id: "blade",
		name: "Artificer Blade",
		cost: 25,
		keywords: ["FACTION"],
		models: true,
		abilities: [createAbility(ability)],
		...enhancement,
	};
}

function createDetachment(
	enhancements: Enhancement[],
	grants?: KeywordGrant[],
): Detachment {
	return {
		id: "host",
		name: "Host",
		army: "Faction",
		abilities: [],
		enhancements,
		grants,
	};
}

const squad = createSquad({ keywords: ["FACTION", "INFANTRY"] });
const captain = createLeader({
	id: "captain",
	name: "Captain",
	keywords: ["FACTION", "INFANTRY", "CHARACTER"],
	points: [{ models: 1, cost: 70 }],
});
const medic = createLeader({
	id: "medic",
	name: "Medic",
	keywords: ["FACTION", "INFANTRY", "CHARACTER"],
});
const hero = createLeader({
	id: "hero",
	name: "Hero",
	keywords: ["FACTION", "INFANTRY", "CHARACTER", "EPIC HERO", "HERO"],
});
const datasheets = new Map(
	[squad, captain, medic, hero].map((unit) => [unit.id, unit]),
);

/** The names of the enhancements that a unit can have, and of who would have them. */
function getOptions(unit: BattleUnit, ...enhancements: Enhancement[]) {
	return getEnhancementOptions(unit, [createDetachment(enhancements)]).map(
		({ enhancement, bearer }) => `${enhancement.name} · ${bearer.name}`,
	);
}

/** Gives a unit the first enhancement of a detachment that it can have. */
function give(unit: BattleUnit, detachment: Detachment, bearer?: string) {
	const option = getEnhancementOptions(unit, [detachment]).find(
		(other) => !bearer || other.bearer.id === bearer,
	);
	if (!option) throw new Error("The unit can't have the enhancement.");

	return setEnhancement(unit, option);
}

function createBattle(
	attacker: BattleUnit,
	...detachments: Detachment[]
): Battle {
	return {
		attacker,
		defender: createUnit(squad, "Faction"),
		attackType: "ranged",
		situation: NO_SITUATION,
		stratagems: { attacker: null, defender: null },
		detachments: { attacker: detachments, defender: [] },
	};
}

/** The effects on each weapon of the unit in melee, by the part that it's from. */
function getWeaponEffects(unit: BattleUnit, detachment: Detachment) {
	const fight = getFight({
		...createBattle(unit, detachment),
		attackType: "melee",
	});
	return Object.fromEntries(
		fight?.attack.weapons.map(({ id, effects }) => [
			unit.weapons.find((weapon) => weapon.id === id)?.partId,
			effects,
		]) ?? [],
	);
}

const ledUnit = attachUnit(createUnit(squad, "Faction"), captain);

describe("the enhancements that a unit can have", () => {
	test("are for characters with the keywords, except epic heroes", () => {
		const blade = createEnhancement();

		expect(getOptions(createUnit(squad), blade)).toEqual([]);
		expect(getOptions(ledUnit, blade)).toEqual(["Artificer Blade · Captain"]);
		expect(getOptions(createUnit(hero), blade)).toEqual([]);
		expect(
			getOptions(ledUnit, createEnhancement({ keywords: ["VEHICLE"] })),
		).toEqual([]);
	});

	test("are for epic heroes if they name them", () => {
		const own = createEnhancement({ keywords: ["HERO"] });

		expect(getOptions(createUnit(hero), own)).toEqual([
			"Artificer Blade · Hero",
		]);
	});

	test("are for each of the characters that can have them", () => {
		expect(getOptions(attachUnit(ledUnit, medic), createEnhancement())).toEqual(
			["Artificer Blade · Captain", "Artificer Blade · Medic"],
		);
	});

	test("can be upgrades for units that aren't characters", () => {
		const upgrade = createEnhancement(
			{ keywords: ["SQUAD"], models: false, upgrade: true },
			{ single: false },
		);

		expect(getOptions(createUnit(squad), upgrade)).toEqual([
			"Artificer Blade · Squad",
		]);
		// The characters that are attached to the unit have it too.
		expect(getOptions(ledUnit, upgrade)).toEqual(["Artificer Blade · Squad"]);
		expect(getOptions(createUnit(captain), upgrade)).toEqual([]);
	});

	test("leave out those that do nothing for the unit", () => {
		const aura = createEnhancement(
			{},
			{ single: false, keywords: ["VEHICLE"] },
		);
		const command = createEnhancement({}, { single: false, leading: true });

		expect(getOptions(ledUnit, aura)).toEqual([]);
		expect(getOptions(ledUnit, command)).toEqual(["Artificer Blade · Captain"]);
		expect(getOptions(createUnit(captain), command)).toEqual([]);
	});

	test("are for units that can be selected for the keywords, which they have once they're given one", () => {
		const detachment = createDetachment(
			[createEnhancement({ keywords: ["FACTION KHORNE"] })],
			[
				{ keyword: "CHARACTER", keywords: ["SQUAD"], selected: true },
				{ keyword: "KHORNE", keywords: ["FACTION"], selected: true },
				{ keyword: "NURGLE", keywords: ["FACTION"], selected: true },
			],
		);
		const unit = createUnit(squad);
		const getKeywords = (other: BattleUnit) =>
			getPartKeywords(other, [detachment]).get("squad");

		expect(getKeywords(unit)).toEqual(["FACTION", "INFANTRY", "SQUAD"]);
		expect(getKeywords(give(unit, detachment))).toEqual([
			"FACTION",
			"INFANTRY",
			"SQUAD",
			"CHARACTER",
			"KHORNE",
		]);
	});
});

describe("the enhancement of a unit", () => {
	test("changes its bearer, the unit that it leads, or the models that it names", () => {
		const getEffects = (ability: Partial<UnitAbility>) => {
			const detachment = createDetachment([createEnhancement({}, ability)]);
			return getWeaponEffects(give(ledUnit, detachment), detachment);
		};
		const [none, plusOne]: Effect[][] = [[], [plusOneToHit]];

		expect(getEffects({})).toEqual({ squad: none, captain: plusOne });
		expect(getEffects({ single: false })).toEqual({
			squad: plusOne,
			captain: plusOne,
		});
		expect(getEffects({ single: false, leading: true })).toEqual({
			squad: plusOne,
			captain: plusOne,
		});
		expect(
			getEffects({ single: false, keywords: ["SQUAD"], models: true }),
		).toEqual({ squad: plusOne, captain: none });
	});

	test("starts switched off where it depends on the game", () => {
		const detachment = createDetachment([
			createEnhancement({}, { optional: true }),
		]);
		const unit = give(ledUnit, detachment);
		const [rule] = getEnhancementRules(unit, [detachment]);
		if (!rule) throw new Error("The enhancement needs a rule.");

		expect(getWeaponEffects(unit, detachment).captain).toEqual([]);
		const enhancement = switchRule(rule.source, rule.index, true);
		expect(
			getWeaponEffects({ ...unit, enhancement }, detachment).captain,
		).toEqual([plusOneToHit]);
	});

	test("adds to what its bearer costs", () => {
		const detachment = createDetachment([createEnhancement()]);

		expect(getPoints(ledUnit)).toBe(150);
		expect(getPoints(give(ledUnit, detachment))).toBe(175);
	});

	test("counts among the points that its bearer loses, with the wounds that it adds", () => {
		const detachment = createDetachment([
			createEnhancement(
				{},
				{ side: "defence", effects: [{ type: "wounds", value: 3 }] },
			),
		]);
		const defender = give(createUnit(captain), detachment);
		const cannon = createWeapon({
			profiles: [
				{
					attacks: "20",
					strength: 20,
					ap: 6,
					damage: "8",
					keywords: ["TORRENT", "DEVASTATING WOUNDS"],
				},
			],
		});
		const fight = getFight({
			...createBattle(createUnit(createSquad({ weapons: [cannon] }))),
			defender,
			detachments: { attacker: [], defender: [detachment] },
		});
		if (!fight) throw new Error("The fight can't start.");

		// All of its 95 points, and not more because of the extra wounds.
		expect(getPointsLost(defender, simulate(fight))).toBeCloseTo(95);
	});

	test("goes with its bearer", () => {
		const detachment = createDetachment([createEnhancement()]);
		const unit = give(attachUnit(ledUnit, medic), detachment, "captain");

		expect(detachUnit(unit, "captain").enhancement).toBeUndefined();
		expect(detachUnit(unit, "medic").enhancement).toEqual(unit.enhancement);
		const alone = give(createUnit(captain), detachment);
		expect(joinUnit(alone, squad).enhancement).toEqual(alone.enhancement);
	});

	test("goes with its detachment, and gets its latest rules", () => {
		const old = createDetachment([
			createEnhancement({ cost: 10 }, { optional: true }),
		]);
		const given = give(ledUnit, old);
		const unit: BattleUnit = given.enhancement
			? { ...given, enhancement: switchRule(given.enhancement, 0, true) }
			: given;
		const fresh = createDetachment([
			createEnhancement({ cost: 30 }, { optional: true }),
		]);

		expect(refreshEnhancement(unit, [old])).toBe(unit);
		expect(refreshEnhancement(unit, [fresh]).enhancement).toMatchObject({
			cost: 30,
			bearer: "captain",
			switched: { 0: true },
		});
		expect(refreshEnhancement(unit, [])).not.toHaveProperty("enhancement");
		const battle = fitBattle(
			createBattle(unit),
			datasheets,
			new Map(),
			new Map([[fresh.id, fresh]]),
		);
		expect(battle.attacker).not.toHaveProperty("enhancement");
	});
});

describe("shared fights", () => {
	const host = createDetachment([createEnhancement({}, { optional: true })]);
	const detachments = new Map([[host.id, host]]);
	const unit = attachUnit(ledUnit, medic);

	function share(battle: Battle) {
		return describeFight(battle, datasheets, new Map(), detachments);
	}

	test("only name the enhancement, unless the player changed who has it", () => {
		const shared = share(createBattle(give(unit, host), host));

		expect(shared).toMatchObject({ d: [["host"], []], e: ["blade", null] });
		expect(shared).not.toHaveProperty("x");
		expect(share(createBattle(give(unit, host, "medic"), host)).x).toEqual({
			attacker: { enhancement: { bearer: "medic" } },
		});
		expect(share(createBattle(unit, host))).not.toHaveProperty("e");
	});

	test("open with the enhancement and the rules switched in it", () => {
		const given = give(unit, host, "medic");
		const battle = createBattle(
			given.enhancement
				? { ...given, enhancement: switchRule(given.enhancement, 0, true) }
				: given,
			host,
		);
		const shared = share(battle);

		expect(isSharedFight(JSON.parse(JSON.stringify(shared)))).toBe(true);
		expect(isSharedFight({ ...shared, e: ["blade"] })).toBe(false);
		expect(rebuildFight(shared, datasheets, new Map(), detachments)).toEqual(
			JSON.parse(JSON.stringify(battle)),
		);
	});

	test("open without an enhancement that's gone, whatever the player changed about it", () => {
		const shared = share(createBattle(give(unit, host, "medic"), host));
		const { attacker } = rebuildFight(
			shared,
			datasheets,
			new Map(),
			new Map([[host.id, createDetachment([])]]),
		);

		expect(attacker?.parts).toHaveLength(3);
		expect(attacker).not.toHaveProperty("enhancement");
	});
});
