import type { Ability, UnitAbility } from "@/catalogue/types";
import { isForAttack } from "@/simulation/effects";
import type { AttackType } from "@/simulation/types";
import { getUnitArmyRules } from "./army-rules";
import { describeAbility } from "./describe";
import { getRuleSwitches, isSwitchable, type UnitRule } from "./detachments";
import { getEnhancementRules } from "./enhancements";
import type {
	BattleArmyRule,
	BattleDetachment,
	BattleEnhancement,
	BattleUnit,
} from "./types";

/** The rules that a unit has for one side of a fight, by what gives them to it. */
export interface SideRules {
	army: UnitRule<BattleArmyRule>[];
	enhancement: UnitRule<BattleEnhancement>[];
	detachments: UnitRule[];
}

/**
 * The rules of the unit's army, enhancement and detachments that the player can switch for this type of attack, or for
 * either without one.
 */
export function getSideRules(
	unit: BattleUnit,
	detachments: BattleDetachment[],
	side: Ability["side"],
	type?: AttackType,
): SideRules {
	const isShown = (rule: { ability: UnitAbility }) =>
		isSwitchable(rule, side, type);
	return {
		army: getUnitArmyRules(unit, detachments).filter(isShown),
		enhancement: getEnhancementRules(unit, detachments).filter(isShown),
		detachments: getRuleSwitches(unit, detachments, side, type),
	};
}

/** Describes what a rule does for this type of attack. What it does for the other one would only be in the way. */
export function describeRule(ability: Ability, type?: AttackType): string {
	return describeAbility({
		...ability,
		effects: ability.effects.filter((effect) => isForAttack(effect, type)),
	});
}

/** All of them, whatever gives them to the unit. */
function listRules({ army, enhancement, detachments }: SideRules) {
	return [...army, ...enhancement, ...detachments];
}

/** Names the abilities that are switched on, or says what they do if others have the same name. */
export function listActive(
	rules: { ability: Ability; active: boolean }[],
	type?: AttackType,
): string[] {
	const names = rules.map(({ ability }) => ability.name);
	const isShared = (name: string) =>
		names.indexOf(name) !== names.lastIndexOf(name);
	const active = rules
		.filter((rule) => rule.active)
		.map(({ ability }) =>
			isShared(ability.name) ? describeRule(ability, type) : ability.name,
		);
	return [...new Set(active)];
}

/** Names the rules of a unit that are switched on. */
export function listActiveRules(rules: SideRules, type?: AttackType): string[] {
	return listActive(listRules(rules), type);
}

/** Whether a unit has rules that it didn't have before and that the player can still switch on. */
export function hasNewSwitches(before: SideRules, after: SideRules): boolean {
	const getKey = ({ source, index }: ReturnType<typeof listRules>[number]) =>
		`${source.id}-${index}`;
	const known = new Set(listRules(before).map(getKey));
	return listRules(after).some(
		(rule) => !rule.active && !known.has(getKey(rule)),
	);
}
