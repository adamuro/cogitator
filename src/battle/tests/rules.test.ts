import { describe, expect, test } from "@jest/globals";
import type { Detachment, Enhancement, UnitAbility } from "@/catalogue/types";
import type { Effect } from "@/simulation/effects";
import { switchRule } from "../detachments";
import {
	describeRule,
	getSideRules,
	hasNewSwitches,
	listActiveRules,
} from "../rules";
import type { BattleDetachment, BattleUnit } from "../types";
import { createUnit } from "../unit";
import { createSquad } from "./fixtures";

const lethal: Effect = { type: "keyword", value: "LETHAL HITS" };
const sustained: Effect = { type: "keyword", value: "SUSTAINED HITS 1" };
const plusOneToHit: Effect = { type: "hitRoll", value: 1 };
const plusOneToWound: Effect = { type: "woundRoll", value: 1 };

function createRule(ability: Partial<UnitAbility> = {}): UnitAbility {
	return {
		name: "Marks",
		side: "attack",
		effects: [lethal],
		optional: true,
		...ability,
	};
}

function createDetachment(abilities: UnitAbility[], id = "host"): Detachment {
	return { id, name: "Host", army: "Faction", abilities, enhancements: [] };
}

const pacts = {
	id: "pacts",
	name: "Dark Pacts",
	abilities: [
		createRule({ name: "Dark Pacts", alternative: true }),
		createRule({
			name: "Dark Pacts",
			alternative: true,
			effects: [sustained],
		}),
	],
};
const squad = createUnit(createSquad({ keywords: ["FACTION", "INFANTRY"] }));
const pactSquad = createUnit(
	createSquad({ keywords: ["FACTION", "INFANTRY"], armyRules: [pacts] }),
);

/** The rules of a unit that attacks by shooting. */
const getRules = (unit: BattleUnit, ...detachments: BattleDetachment[]) =>
	getSideRules(unit, detachments, "attack", "ranged");
const list = (unit: BattleUnit, ...detachments: BattleDetachment[]) =>
	listActiveRules(getRules(unit, ...detachments), "ranged");

describe("getSideRules", () => {
	test("keeps the rules apart by what gives them, for one side and type of attack", () => {
		const detachment = createDetachment([
			createRule(),
			createRule({ side: "defence" }),
			createRule({ effects: [{ ...lethal, when: { attack: "melee" } }] }),
		]);
		const { army, enhancement, detachments } = getRules(pactSquad, detachment);
		expect(army.map(({ index }) => index)).toEqual([0, 1]);
		expect(enhancement).toEqual([]);
		expect(detachments.map(({ index }) => index)).toEqual([0]);
	});

	test("has those for either type of attack if a unit is attacked in both ways", () => {
		const rules = createDetachment([
			createRule({ side: "defence" }),
			createRule({
				side: "defence",
				effects: [{ ...lethal, when: { attack: "ranged" } }],
			}),
			createRule({
				side: "defence",
				effects: [{ ...lethal, when: { attack: "melee" } }],
			}),
			createRule(),
		]);
		const { detachments } = getSideRules(squad, [rules], "defence");
		expect(detachments.map(({ index }) => index)).toEqual([0, 1, 2]);
	});
});

describe("describeRule", () => {
	const rule = createRule({
		effects: [plusOneToHit, { ...lethal, when: { attack: "melee" } }],
	});

	test("leaves out what the rule does for the other type of attack", () => {
		expect(describeRule(rule, "ranged")).toBe("+1 to hit");
		expect(describeRule(rule, "melee")).toBe("+1 to hit, Lethal Hits in melee");
	});

	test("says everything if the type of attack can be either", () => {
		expect(describeRule(rule)).toBe("+1 to hit, Lethal Hits in melee");
	});

	test("names the weapon if the rule is only for one", () => {
		const rule = createRule({
			effects: [{ ...lethal, when: { attack: "melee" } }],
			weapon: "Relic blade",
		});
		expect(describeRule(rule, "melee")).toBe("Lethal Hits with relic blade");
	});
});

describe("listActiveRules", () => {
	test("names the rules that are switched on", () => {
		const detachment = createDetachment([
			createRule({ name: "Always", optional: undefined }),
			createRule({ name: "Sometimes", effects: [sustained] }),
		]);
		expect(list(squad, detachment)).toEqual(["Always"]);
		expect(list(squad, switchRule(detachment, 1, true))).toEqual([
			"Always",
			"Sometimes",
		]);
	});

	test("says what a rule does if others have its name", () => {
		const martyrs = createDetachment([
			createRule({ name: "Blood", effects: [plusOneToHit] }),
			createRule({ name: "Blood", effects: [plusOneToWound] }),
		]);
		expect(list(squad, switchRule(martyrs, 1, true))).toEqual(["+1 to wound"]);
		const chosen = { ...pactSquad, switched: { pacts: { 1: true } } };
		expect(list(chosen)).toEqual(["Sustained Hits 1"]);
	});
});

describe("hasNewSwitches", () => {
	test("finds rules that the player can switch on since the unit changed", () => {
		const before = getRules(squad);
		const detachment = createDetachment([createRule()]);
		const after = getRules(squad, detachment);
		expect(hasNewSwitches(before, after)).toBe(true);
		expect(hasNewSwitches(after, after)).toBe(false);
		expect(hasNewSwitches(after, before)).toBe(false);
		// Switching one off isn't new either.
		const on = getRules(squad, switchRule(detachment, 0, true));
		expect(hasNewSwitches(on, after)).toBe(false);
	});

	test("leaves out rules that already work", () => {
		const always = createDetachment([createRule({ optional: undefined })]);
		expect(hasNewSwitches(getRules(squad), getRules(squad, always))).toBe(
			false,
		);
	});

	test("finds the rule of an enhancement that replaces another one", () => {
		const give = (id: string): BattleUnit => {
			const enhancement: Enhancement = {
				id,
				name: id,
				cost: 10,
				abilities: [createRule({ name: id })],
			};
			const bearer = squad.parts[0]?.id ?? "";
			return {
				...squad,
				enhancement: { ...enhancement, detachment: "host", bearer },
			};
		};
		expect(hasNewSwitches(getRules(give("Axe")), getRules(give("Orb")))).toBe(
			true,
		);
	});
});
