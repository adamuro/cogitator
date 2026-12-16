import { describe, expect, test } from "@jest/globals";
import type { Ability } from "@/catalogue/types";
import type { Effect } from "@/simulation/effects";
import type { AttackType, Situation } from "@/simulation/types";
import { NO_DETACHMENTS } from "../detachments";
import { getBackfires } from "../mortal-wounds";
import {
	getAttackingWeapons,
	getAttackType,
	getFight,
	getRelevantSituation,
	NO_SITUATION,
} from "../simulation";
import { NO_STRATAGEMS } from "../stratagems";
import type { BattleUnit } from "../types";
import { attachUnit, createUnit } from "../unit";
import { createLeader, createSquad, createWeapon } from "./fixtures";

type MortalWounds = Extract<Effect, { type: "mortalWounds" }>;

function createAbility(
	effect: Partial<MortalWounds> = {},
	ability: Partial<Ability> = {},
): Ability {
	return {
		name: "Hammer of Wrath",
		side: "attack",
		effects: [{ type: "mortalWounds", value: 4, dice: "models", ...effect }],
		...ability,
	};
}

/** The weapons and rules that a unit attacks with, by their names. */
function getAttacks(
	attacker: BattleUnit,
	{
		type = "ranged" as AttackType,
		situation = {} as Partial<Situation>,
		keywords = ["INFANTRY"],
	} = {},
) {
	const fight = getFight({
		attacker,
		defender: createUnit(createSquad({ id: "enemy", keywords })),
		attackType: type,
		situation: { ...NO_SITUATION, ...situation },
		stratagems: NO_STRATAGEMS,
		detachments: NO_DETACHMENTS,
	});
	return fight?.attack.weapons ?? [];
}

const getNames = (...args: Parameters<typeof getAttacks>) =>
	getAttacks(...args).map(({ profile }) => profile.name ?? "weapon");

const createAttacker = (ability: Ability, squad = {}) =>
	createUnit(createSquad({ abilities: [ability], ...squad }));

describe("abilities that inflict mortal wounds", () => {
	test("are attacks of their own, before or after those of the weapons", () => {
		const before = createAttacker(createAbility());
		const after = createAttacker(createAbility({ after: "attacks" }));

		expect(getNames(before)).toEqual(["Hammer of Wrath", "weapon"]);
		expect(getNames(after)).toEqual(["weapon", "Hammer of Wrath"]);
	});

	test("that the player has to switch on do nothing before", () => {
		const unit = createAttacker(createAbility({}, { optional: true }));
		const used = {
			...unit,
			abilities: unit.abilities.map((ability) => ({
				...ability,
				active: true,
			})),
		};

		expect(getNames(unit)).toEqual(["weapon"]);
		expect(getNames(used)).toEqual(["Hammer of Wrath", "weapon"]);
	});

	test("after a charge need the unit to have charged", () => {
		const unit = createAttacker(
			createAbility({ when: { attack: "melee", situation: "charged" } }),
		);
		const type = "melee";

		expect(getNames(unit, { type })).toEqual(["weapon"]);
		expect(getNames(unit, { type, situation: { charged: true } })).toEqual([
			"Hammer of Wrath",
			"weapon",
		]);
		expect(getNames(unit, { situation: { charged: true } })).toEqual([
			"weapon",
		]);
		// The player can always say that it has.
		expect(
			getRelevantSituation(getAttackingWeapons(unit, type), NO_SITUATION, []),
		).toContain("charged");
	});

	test("depend on the keywords of the target", () => {
		const unit = createAttacker({
			...createAbility(),
			effects: [
				{
					type: "mortalWounds",
					value: 2,
					dice: 1,
					when: { target: "NON-VEHICLE" },
				},
				{
					type: "mortalWounds",
					value: 2,
					dice: 3,
					when: { target: "VEHICLE" },
				},
			],
		});
		const getDice = (keywords: string[]) =>
			getAttacks(unit, { keywords })[0]?.profile.attacks;

		expect(getDice(["INFANTRY"])).toBe("1");
		expect(getDice(["VEHICLE"])).toBe("3");
	});

	test("aren't used in Overwatch, unless the unit has nothing else", () => {
		const situation = { snapShooting: true };
		const ability = createAbility();

		expect(getNames(createAttacker(ability), { situation })).toEqual([
			"weapon",
		]);
		expect(
			getNames(createAttacker(ability, { weapons: [] }), { situation }),
		).toEqual(["Hammer of Wrath"]);
	});

	test("let units without weapons attack", () => {
		const spores = createAttacker(createAbility(), { weapons: [] });

		expect(getNames(spores)).toEqual(["Hammer of Wrath"]);
		expect(getNames(spores, { type: "melee" })).toEqual(["Hammer of Wrath"]);
		expect(getAttackType(spores)).toBe("ranged");
	});

	test("can come with one weapon", () => {
		const mortar = createWeapon({ name: "Mortar" });
		const ability = createAbility({ after: "hits" }, { weapon: "Mortar" });
		const [, shot] = getAttacks(createAttacker(ability, { weapons: [mortar] }));

		expect(shot?.mortalWounds?.hitBy).toEqual([
			createAttacker(ability, { weapons: [mortar] }).weapons[0]?.id,
		]);
		expect(getNames(createAttacker(ability))).toEqual(["weapon"]);
	});
});

describe("the dice of abilities that inflict mortal wounds", () => {
	const getDice = (unit: BattleUnit) =>
		getAttacks(unit).find(({ mortalWounds }) => mortalWounds)?.profile.attacks;
	const lead = (dice: MortalWounds["dice"]) =>
		attachUnit(
			createUnit(createSquad()),
			createLeader({ abilities: [createAbility({ dice })] }),
		);

	test.each([
		["every model of the unit", "models", "6"],
		["the models that have the rule", "part", "1"],
		["the wounds of the model that has it", "wounds", "5"],
		["no more than it says", 2, "2"],
	] as const)("are one for %s", (_, dice, expected) => {
		expect(getDice(lead(dice))).toBe(expected);
	});

	test("are one for each enemy model, as many as there are", () => {
		const [rule] = getAttacks(
			createAttacker(createAbility({ dice: "targets" })),
		);

		expect(rule?.profile.attacks).toBe("1");
		expect(rule?.mortalWounds?.isPerTarget).toBe(true);
	});

	test("can cost the unit as many wounds as they roll", () => {
		const rule = createAbility({ dice: 6, backfire: 1, ownWounds: "D3" });

		expect(getBackfires(getAttacks(createAttacker(rule)))).toEqual([
			["Hammer of Wrath", 2],
		]);
	});
});
