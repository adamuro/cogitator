import { describe, expect, test } from "@jest/globals";
import type { Detachment, UnitAbility } from "@/catalogue/types";
import type { Effect } from "@/simulation/effects";
import {
	addDetachments,
	getRuleSwitches,
	groupAlternatives,
	isFor,
	NO_DETACHMENTS,
	switchRule,
} from "../detachments";
import { fitBattle } from "../refresh";
import { describeFight, rebuildFight } from "../share";
import { getFight, NO_SITUATION } from "../simulation";
import type { Battle, BattleDetachment, BattleUnit } from "../types";
import { attachUnit, createUnit } from "../unit";
import { createLeader, createSquad } from "./fixtures";

const plusOneToHit: Effect = { type: "hitRoll", value: 1 };
const minusOneToWound: Effect = { type: "woundRoll", value: -1 };

function createRule(rule: Partial<UnitAbility> = {}): UnitAbility {
	return {
		name: "Rule",
		side: "attack",
		effects: [plusOneToHit],
		keywords: ["FACTION"],
		...rule,
	};
}

function createDetachment(...abilities: UnitAbility[]): Detachment {
	return {
		id: "host",
		name: "Host",
		army: "Faction",
		abilities,
		enhancements: [],
	};
}

const squad = createSquad({ keywords: ["FACTION", "INFANTRY"] });
const leader = createLeader({ keywords: ["FACTION", "INFANTRY", "CHARACTER"] });
const datasheets = new Map([squad, leader].map((unit) => [unit.id, unit]));

function createSquadUnit(): BattleUnit {
	return createUnit(squad, "Faction");
}

function createLedUnit(): BattleUnit {
	return attachUnit(createSquadUnit(), leader);
}

/** The effects on each weapon of the unit for one type of attack, by the name of the weapon. */
function getWeaponEffects(
	unit: BattleUnit,
	detachments: BattleDetachment[],
	attackType: Battle["attackType"] = "melee",
) {
	const fight = getFight({
		attacker: unit,
		defender: createSquadUnit(),
		attackType,
		situation: NO_SITUATION,
		stratagems: { attacker: null, defender: null },
		detachments: { attacker: detachments, defender: [] },
	});
	return Object.fromEntries(
		fight?.attack.weapons.map(({ id, effects }) => [
			unit.weapons.find((weapon) => weapon.id === id)?.name,
			effects,
		]) ?? [],
	);
}

describe("keywords of rules", () => {
	test("are whole keywords of the unit, which a rule can name together", () => {
		const vehicle = ["ADEPTUS ASTARTES", "VEHICLE", "IMPERIUM"];
		expect(isFor({ keywords: ["ADEPTUS ASTARTES VEHICLE"] }, vehicle)).toBe(
			true,
		);
		expect(
			isFor({ keywords: ["ADEPTUS ASTARTES VEHICLE"] }, ["ADEPTUS ASTARTES"]),
		).toBe(false);
		expect(isFor({ keywords: ["ADEPTUS"] }, vehicle)).toBe(false);
	});

	test("can be plural", () => {
		expect(
			isFor({ keywords: ["WAR DOGS"] }, ["CHAOS KNIGHTS", "WAR DOG"]),
		).toBe(true);
		expect(isFor({ excluded: ["EPIC HEROES"] }, ["EPIC HERO"])).toBe(false);
	});

	test("can leave units out", () => {
		const keywords = { keywords: ["NECRONS"], excluded: ["MONSTER"] };
		expect(isFor(keywords, ["NECRONS", "INFANTRY"])).toBe(true);
		expect(isFor(keywords, ["NECRONS", "MONSTER"])).toBe(false);
	});

	test("are for every unit if a rule names none", () => {
		expect(isFor({}, ["ORKS"])).toBe(true);
	});
});

describe("rules of detachments", () => {
	test("are the whole unit's if all of its parts have the keywords", () => {
		const unit = addDetachments(createLedUnit(), [
			createDetachment(createRule()),
		]);

		expect(unit.abilities).toEqual([
			{
				name: "Rule",
				side: "attack",
				effects: [plusOneToHit],
				id: "host-0",
				partId: "squad",
				active: true,
			},
		]);
	});

	test("for models are only for the parts with the keywords", () => {
		const rule = createRule({ keywords: ["CHARACTER"], models: true });

		expect(getWeaponEffects(createLedUnit(), [createDetachment(rule)])).toEqual(
			{ Knife: [], "Relic blade": [plusOneToHit] },
		);
	});

	test("for units are the whole unit's, which has the keywords of all of its models", () => {
		const rule = createRule({ keywords: ["CHARACTER"] });

		expect(getWeaponEffects(createLedUnit(), [createDetachment(rule)])).toEqual(
			{ Knife: [plusOneToHit], "Relic blade": [plusOneToHit] },
		);
		expect(
			getWeaponEffects(createSquadUnit(), [createDetachment(rule)]),
		).toEqual({ Knife: [] });
	});

	test("leave out whole units, or only the models, with other keywords", () => {
		const excluded = { excluded: ["CHARACTER"] };

		expect(
			getWeaponEffects(createLedUnit(), [
				createDetachment(createRule(excluded)),
			]),
		).toEqual({ Knife: [], "Relic blade": [] });
		expect(
			getWeaponEffects(createLedUnit(), [
				createDetachment(createRule({ ...excluded, models: true })),
			]),
		).toEqual({ Knife: [plusOneToHit], "Relic blade": [] });
	});

	test("can be for a datasheet by its name", () => {
		const rule = createRule({ keywords: ["FACTION SQUADS"], models: true });

		expect(getWeaponEffects(createLedUnit(), [createDetachment(rule)])).toEqual(
			{ Knife: [plusOneToHit], "Relic blade": [] },
		);
	});

	test("for leading a unit are given to it by the characters that lead it", () => {
		const rule = createRule({ keywords: ["CHARACTER"], leading: true });
		const detachments = [createDetachment(rule)];

		expect(getWeaponEffects(createLedUnit(), detachments)).toEqual({
			Knife: [plusOneToHit],
			"Relic blade": [plusOneToHit],
		});
		expect(
			getWeaponEffects(createUnit(leader, "Faction"), detachments),
		).toEqual({ "Relic blade": [] });

		const ownRule = createRule({ leading: true, single: true });
		expect(
			getWeaponEffects(createLedUnit(), [createDetachment(ownRule)]),
		).toEqual({ Knife: [], "Relic blade": [plusOneToHit] });
	});

	test("start switched off if they depend on the game", () => {
		const detachment = createDetachment(createRule({ optional: true }));
		const switched = switchRule(detachment, 0, true);

		expect(getWeaponEffects(createSquadUnit(), [detachment])).toEqual({
			Knife: [],
		});
		expect(switched.switched).toEqual({ 0: true });
		expect(getWeaponEffects(createSquadUnit(), [switched])).toEqual({
			Knife: [plusOneToHit],
		});
		// Switching it back off is how it starts, so it isn't remembered.
		expect(switchRule(switched, 0, false)).toEqual(detachment);
	});

	test("with alternatives can only use one at a time", () => {
		const detachment = createDetachment(
			createRule({ alternative: true }),
			createRule({ alternative: true, optional: true }),
			createRule({ name: "Other", alternative: true, optional: true }),
			createRule(),
		);
		const second = switchRule(detachment, 1, true);

		expect(second.switched).toEqual({ 0: false, 1: true });
		// Without the second one, it's the first one again, which starts switched on.
		expect(switchRule(second, 1, false)).toEqual(detachment);
		expect(switchRule(second, 0, true)).toEqual(detachment);
		// They can all be switched off too.
		expect(switchRule(detachment, 0, false).switched).toEqual({ 0: false });
		// Those of another rule are a choice of their own.
		expect(switchRule(second, 2, true).switched).toEqual({
			0: false,
			1: true,
			2: true,
		});
		expect(switchRule(second, 3, false).switched).toEqual({
			0: false,
			1: true,
			3: false,
		});
	});

	test("with alternatives are shown together", () => {
		const rules = getRuleSwitches(
			createSquadUnit(),
			[
				createDetachment(
					createRule({ alternative: true }),
					createRule({ name: "Other" }),
					createRule({ alternative: true, optional: true }),
					createRule(),
				),
			],
			"attack",
			"ranged",
		);

		expect(
			groupAlternatives(rules).map((group) => group.map(({ index }) => index)),
		).toEqual([[0, 2], [1], [3]]);
	});

	test("give keywords to units, which other rules can be for", () => {
		const detachment: Detachment = {
			...createDetachment(createRule({ keywords: ["KILLER"] })),
			grants: [{ keyword: "KILLER", keywords: ["INFANTRY"] }],
		};
		const fight = getFight({
			attacker: createSquadUnit(),
			defender: createSquadUnit(),
			attackType: "ranged",
			situation: NO_SITUATION,
			stratagems: { attacker: null, defender: null },
			detachments: { attacker: [detachment], defender: [detachment] },
		});

		expect(fight?.attack.weapons[0]?.effects).toEqual([plusOneToHit]);
		// Weapons that are better against some keywords are better against these too.
		expect(fight?.target.keywords).toContain("KILLER");
	});

	test("can be switched where they change this side of the fight", () => {
		const detachment = createDetachment(
			createRule(),
			createRule({
				effects: [{ ...plusOneToHit, when: { attack: "melee" } }],
			}),
			createRule({ side: "defence", effects: [minusOneToWound] }),
			createRule({ keywords: ["MONSTER"] }),
		);
		const switches = getRuleSwitches(
			createSquadUnit(),
			[detachment],
			"attack",
			"ranged",
		);

		expect(switches.map(({ index, active }) => ({ index, active }))).toEqual([
			{ index: 0, active: true },
		]);
	});
});

describe("fights", () => {
	test("have the rules of each side's detachments", () => {
		const fight = getFight({
			attacker: createSquadUnit(),
			defender: createSquadUnit(),
			attackType: "ranged",
			situation: NO_SITUATION,
			stratagems: { attacker: null, defender: null },
			detachments: {
				attacker: [createDetachment(createRule())],
				defender: [
					createDetachment(
						createRule({ side: "defence", effects: [minusOneToWound] }),
					),
				],
			},
		});

		expect(fight?.attack.weapons[0]?.effects).toEqual([plusOneToHit]);
		expect(fight?.target.effects).toEqual([minusOneToWound]);
	});
});

describe("saved fights", () => {
	const host = createDetachment(createRule({ optional: true }));
	const other: Detachment = { ...host, id: "other", army: "Other" };
	const detachments = new Map([host, other].map((item) => [item.id, item]));

	function createBattle(chosen: BattleDetachment[] = []): Battle {
		return {
			attacker: createSquadUnit(),
			defender: createSquadUnit(),
			attackType: "ranged",
			situation: NO_SITUATION,
			stratagems: { attacker: null, defender: null },
			detachments: { attacker: chosen, defender: [] },
		};
	}

	test("get the latest rules of their detachments, without those of other armies", () => {
		const saved = createBattle([
			{ ...host, name: "Old name", switched: { 0: true } },
			other,
		]);

		expect(
			fitBattle(saved, datasheets, new Map(), detachments).detachments,
		).toEqual({ attacker: [{ ...host, switched: { 0: true } }], defender: [] });
	});

	test("keep one of the alternatives that were switched on together, and no rules that are gone", () => {
		const choice = createDetachment(
			createRule({ alternative: true, optional: true }),
			createRule({ alternative: true, optional: true }),
		);
		const saved = createBattle([
			{ ...choice, switched: { 0: true, 1: true, 2: true } },
		]);
		const fitted = fitBattle(
			saved,
			datasheets,
			new Map(),
			new Map([[choice.id, choice]]),
		);

		expect(fitted.detachments.attacker).toEqual([
			{ ...choice, switched: { 1: true } },
		]);
	});

	test("from before detachments have none", () => {
		const { detachments: _, ...saved } = createBattle();
		const fitted = fitBattle(
			saved as Battle,
			datasheets,
			new Map(),
			detachments,
		);

		expect(fitted.detachments).toEqual(NO_DETACHMENTS);
		expect(fitBattle(fitted, datasheets, new Map(), detachments)).toBe(fitted);
	});

	test("are shared with their detachments and the rules switched in them", () => {
		const battle = createBattle([switchRule(host, 0, true)]);
		const shared = describeFight(battle, datasheets, new Map(), detachments);

		expect(shared.d).toEqual([["host"], []]);
		expect(rebuildFight(shared, datasheets, new Map(), detachments)).toEqual(
			battle,
		);
		expect(
			describeFight(createBattle(), datasheets, new Map(), detachments),
		).not.toHaveProperty("d");
	});
});
