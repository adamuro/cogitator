import { describe, expect, test } from "@jest/globals";
import type {
	ArmyRule,
	Detachment,
	Enhancement,
	UnitAbility,
} from "@/catalogue/types";
import type { Effect } from "@/simulation/effects";
import { getArmyRules, getUnitArmyRules, setArmyRule } from "../army-rules";
import { switchRule } from "../detachments";
import { getEnhancementOptions, setEnhancement } from "../enhancements";
import { fitBattle } from "../refresh";
import { describeFight, rebuildFight } from "../share";
import { getFight, NO_SITUATION } from "../simulation";
import type { Battle, BattleDetachment, BattleUnit } from "../types";
import { attachUnit, createUnit, detachUnit, joinUnit } from "../unit";
import { createLeader, createSquad } from "./fixtures";

const lethal: Effect = { type: "keyword", value: "LETHAL HITS" };
const sustained: Effect = { type: "keyword", value: "SUSTAINED HITS 1" };
const minusOneToHit: Effect = { type: "hitRoll", value: -1 };

function createPact(ability: Partial<UnitAbility> = {}): UnitAbility {
	return {
		name: "Dark Pacts",
		side: "attack",
		effects: [lethal],
		optional: true,
		alternative: true,
		...ability,
	};
}

const pacts: ArmyRule = {
	id: "pacts",
	name: "Dark Pacts",
	abilities: [
		createPact(),
		createPact({ effects: [sustained] }),
		createPact({ side: "defence", effects: [minusOneToHit] }),
	],
};
const keywords = ["FACTION", "INFANTRY"];
const squad = createSquad({ keywords, armyRules: [pacts] });
const leader = createLeader({
	keywords: [...keywords, "CHARACTER"],
	armyRules: [pacts],
});
const datasheets = new Map([squad, leader].map((unit) => [unit.id, unit]));

function createDetachment(detachment: Partial<Detachment> = {}): Detachment {
	return {
		id: "host",
		name: "Host",
		army: "Faction",
		abilities: [],
		enhancements: [],
		...detachment,
	};
}

/** Switches the abilities at these places on, one after the other. */
function switchOn(
	unit: BattleUnit,
	indexes: number[],
	detachments: BattleDetachment[] = [],
): BattleUnit {
	return indexes.reduce((current, index) => {
		const [rule] = getArmyRules(current, detachments);
		if (!rule) throw new Error("The unit has no rule.");
		return setArmyRule(current, switchRule(rule, index, true));
	}, unit);
}

function createBattle(
	attacker: BattleUnit,
	detachments: BattleDetachment[] = [],
): Battle {
	return {
		attacker,
		defender: createUnit(squad, "Faction"),
		attackType: "melee",
		situation: NO_SITUATION,
		stratagems: { attacker: null, defender: null },
		detachments: { attacker: detachments, defender: [] },
	};
}

/** The effects on each weapon of the unit in melee, by the name of the weapon. */
function getWeaponEffects(
	unit: BattleUnit,
	detachments: BattleDetachment[] = [],
) {
	const fight = getFight(createBattle(unit, detachments));
	const names = new Map(unit.weapons.map(({ id, name }) => [id, name]));
	return Object.fromEntries(
		(fight?.attack.weapons ?? []).map(({ id, effects }) => [
			names.get(id),
			effects,
		]),
	);
}

describe("The rule of an army", () => {
	test("does what the player chooses, for the whole unit", () => {
		const unit = createUnit(squad, "Faction");
		expect(getWeaponEffects(unit)).toEqual({ Knife: [] });

		const led = switchOn(attachUnit(unit, leader), [1]);
		expect(getWeaponEffects(led)).toEqual({
			Knife: [sustained],
			"Relic blade": [sustained],
		});
	});

	test("allows one alternative at a time, or as many as it says", () => {
		const unit = createUnit(squad, "Faction");
		expect(getWeaponEffects(switchOn(unit, [0, 1]))).toEqual({
			Knife: [sustained],
		});

		const three: ArmyRule = {
			...pacts,
			limit: 2,
			abilities: [
				createPact(),
				createPact({ effects: [sustained] }),
				createPact({ effects: [minusOneToHit] }),
			],
		};
		const blessed = createUnit({ ...squad, armyRules: [three] }, "Faction");
		expect(getWeaponEffects(switchOn(blessed, [0, 1]))).toEqual({
			Knife: [lethal, sustained],
		});
		expect(getWeaponEffects(switchOn(blessed, [0, 1, 2]))).toEqual({
			Knife: [sustained, minusOneToHit],
		});
	});

	test("never adds up alternatives that do the same thing", () => {
		const both: ArmyRule = {
			...pacts,
			limit: 2,
			abilities: [createPact(), createPact({ effects: [lethal, sustained] })],
		};
		const unit = createUnit({ ...squad, armyRules: [both] }, "Faction");

		expect(getWeaponEffects(switchOn(unit, [0, 1]))).toEqual({
			Knife: [lethal, sustained],
		});
		expect(getWeaponEffects(switchOn(unit, [1, 0]))).toEqual({
			Knife: [lethal],
		});

		// What doesn't fit doesn't count towards the limit.
		const three: ArmyRule = {
			...both,
			abilities: [createPact({ effects: [minusOneToHit] }), ...both.abilities],
		};
		const other = createUnit({ ...squad, armyRules: [three] }, "Faction");
		expect(getWeaponEffects(switchOn(other, [0, 1, 2]))).toEqual({
			Knife: [minusOneToHit, lethal, sustained],
		});
	});

	test("is a choice of its own for each side of a fight", () => {
		const unit = switchOn(createUnit(squad, "Faction"), [0, 2]);

		expect(unit.switched).toEqual({ pacts: { 0: true, 2: true } });
		const battle = { ...createBattle(unit), defender: unit };
		expect(getFight(battle)?.target.effects).toEqual([minusOneToHit]);
	});

	test("allows two at a time once a character does", () => {
		const creed = { ...leader, armyRules: [{ ...pacts, limit: 2 }] };
		const unit = attachUnit(createUnit(squad, "Faction"), creed);
		const both = switchOn(unit, [0, 1]);

		expect(getWeaponEffects(both).Knife).toEqual([lethal, sustained]);
		// Without the character, it's one at a time again.
		expect(getWeaponEffects(detachUnit(both, creed.id)).Knife).toHaveLength(1);
	});

	test("is only for units with the keywords that it names", () => {
		const orders = {
			...pacts,
			abilities: [createPact({ keywords: ["REGIMENT"] })],
		};
		const officer = createUnit({ ...leader, armyRules: [orders] }, "Faction");
		expect(getUnitArmyRules(officer, [])).toEqual([]);

		// The unit that the officer leads makes it one of them.
		const regiment = createSquad({
			keywords: [...keywords, "REGIMENT"],
			armyRules: [orders],
		});
		const led = switchOn(joinUnit(officer, regiment), [0]);
		expect(getWeaponEffects(led)).toEqual({
			Knife: [lethal],
			"Relic blade": [lethal],
		});
	});

	test("isn't for allies, unless it doesn't ask for its own army", () => {
		expect(getArmyRules(createUnit(squad, "Others"), [])).toEqual([]);
		expect(getArmyRules(createUnit(squad), [])).toEqual([pacts]);

		const anywhere = { ...pacts, forAllies: true };
		const ally = createUnit({ ...squad, armyRules: [anywhere] }, "Others");
		expect(getArmyRules(ally, [])).toEqual([anywhere]);
	});

	test("depends on the army of the detachment, if there's one", () => {
		const own = createDetachment();
		const other = createDetachment({ army: "Others" });

		expect(getArmyRules(createUnit(squad, "Faction"), [other])).toEqual([]);
		expect(getArmyRules(createUnit(squad, "Others"), [own])).toEqual([pacts]);
	});

	test("can come from a detachment, for units with the keywords that it gives them", () => {
		const detachment = createDetachment({
			army: "Others",
			grants: [{ keyword: "UNDIVIDED", keywords: ["INFANTRY"] }],
			gains: [{ ...pacts, keywords: ["FACTION UNDIVIDED"] }],
		});
		const ally = createUnit(squad, "Others");
		expect(getWeaponEffects(switchOn(ally, [1], [detachment]))).toEqual({
			Knife: [],
		});
		expect(
			getWeaponEffects(switchOn(ally, [1], [detachment]), [detachment]),
		).toEqual({ Knife: [sustained] });

		const beast = createSquad({ keywords: ["FACTION", "BEAST"] });
		expect(getArmyRules(createUnit(beast, "Others"), [detachment])).toEqual([]);
	});

	test("is gone with a detachment that takes it away", () => {
		const detachment = createDetachment({ loses: ["Dark Pacts"] });
		const unit = switchOn(createUnit(squad, "Faction"), [0]);

		expect(getWeaponEffects(unit, [detachment])).toEqual({ Knife: [] });
		expect(getWeaponEffects(unit)).toEqual({ Knife: [lethal] });
	});

	test("has no limit with an enhancement that says so", () => {
		const enhancement: Enhancement = {
			id: "voice",
			name: "Voice",
			cost: 20,
			unlimited: true,
			abilities: [],
		};
		const detachment = createDetachment({ enhancements: [enhancement] });
		const led = attachUnit(createUnit(squad, "Faction"), leader);
		const [option] = getEnhancementOptions(led, [detachment]);
		if (!option) throw new Error("The unit can't have the enhancement.");

		const unit = switchOn(setEnhancement(led, option), [0, 1], [detachment]);
		expect(getWeaponEffects(unit, [detachment]).Knife).toEqual([
			lethal,
			sustained,
		]);
		// Units without a choice have no use for it.
		const other = attachUnit(
			createUnit({ ...squad, armyRules: undefined }, "Faction"),
			{ ...leader, armyRules: undefined },
		);
		expect(getEnhancementOptions(other, [detachment])).toEqual([]);
	});
});

describe("Saved fights", () => {
	const battle = createBattle(switchOn(createUnit(squad, "Faction"), [1]));

	test("get the latest rules of their army, and keep what the player chose", () => {
		const { armyRules: _, ...old } = squad;
		const saved = {
			...battle,
			attacker: {
				...createUnit(old, "Faction"),
				switched: { pacts: { 1: true }, gone: { 0: true } },
			},
		};
		const { attacker } = fitBattle(saved, datasheets, new Map());

		expect(attacker?.parts[0]?.armyRules).toEqual([pacts]);
		expect(getWeaponEffects(attacker as BattleUnit)).toEqual({
			Knife: [sustained],
		});
		expect(fitBattle(battle, datasheets, new Map())).toBe(battle);
	});

	test("open from a link as they were", () => {
		const shared = describeFight(battle, datasheets, new Map());

		expect(rebuildFight(shared, datasheets, new Map())).toEqual(battle);
	});
});
