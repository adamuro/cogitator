import { isFor } from "@/catalogue/keywords";
import type { ArmyRule } from "@/catalogue/types";
import {
	getArmy,
	getHolders,
	getPartKeywords,
	isActive,
	isAlly,
	keepSwitched,
	toAbilities,
	type UnitRule,
} from "./detachments";
import type { BattleArmyRule, BattleDetachment, BattleUnit } from "./types";

/**
 * The rules of its army that a unit has, with what the player switched, as far as it can still be used together. A rule
 * is for the whole unit if any part has it, and so is being able to use two of its alternatives, such as two orders.
 * Some detachments give units a rule or take one away, and some enhancements let their unit use every alternative.
 */
export function getArmyRules(
	unit: BattleUnit,
	detachments: BattleDetachment[],
): BattleArmyRule[] {
	const { parts, enhancement, switched = {} } = unit;
	const keywords = [...getPartKeywords(unit, detachments).values()].flat();
	const gained = detachments
		.flatMap(({ gains = [] }) => gains)
		.filter((rule) => isFor(rule, keywords));
	const lost = detachments.flatMap(({ loses = [] }) => loses);
	const army = getArmy(unit, detachments);
	const own = parts.flatMap((part) =>
		(part.armyRules ?? []).filter(
			({ forAllies }) => forAllies || !isAlly(part, army),
		),
	);

	const rules = new Map<string, ArmyRule>();
	for (const rule of [...own, ...gained]) {
		if (lost.includes(rule.name)) continue;
		const other = rules.get(rule.id);
		if (!other || (rule.limit ?? 1) > (other.limit ?? 1)) {
			rules.set(rule.id, rule);
		}
	}
	return [...rules.values()].map((rule) =>
		keepSwitched(
			enhancement?.unlimited ? { ...rule, limit: rule.abilities.length } : rule,
			{ abilities: [], switched: switched[rule.id] },
		),
	);
}

/** What the rules of its army do for a unit, and for which of its parts. */
export function getUnitArmyRules(
	unit: BattleUnit,
	detachments: BattleDetachment[],
): UnitRule<BattleArmyRule>[] {
	const keywords = getPartKeywords(unit, detachments);
	return getArmyRules(unit, detachments).flatMap((source) =>
		source.abilities.flatMap((ability, index) => {
			const parts = getHolders(unit, ability, keywords);
			return parts.length > 0
				? { source, index, ability, parts, active: isActive(source, index) }
				: [];
		}),
	);
}

/** Remembers what the player switched of a rule, as long as that isn't how it starts. */
export function setArmyRule(
	{ switched, ...unit }: BattleUnit,
	{ id, switched: own }: BattleArmyRule,
): BattleUnit {
	const { [id]: _, ...others } = switched ?? {};
	const changed = own ? { ...others, [id]: own } : others;
	return Object.keys(changed).length > 0
		? { ...unit, switched: changed }
		: unit;
}

/**
 * Switches the rules of its army for a unit the way that they are for another one, as far as it has them, since many are
 * for the whole army or about the target, such as Doctrina Imperatives and For the Greater Good.
 */
export function copySwitched(
	unit: BattleUnit,
	other: BattleUnit | null,
	detachments: BattleDetachment[],
): BattleUnit {
	const known = getArmyRules(unit, detachments).map(({ id }) => id);
	const switched = Object.entries(other?.switched ?? {}).filter(([id]) =>
		known.includes(id),
	);
	return switched.length > 0
		? { ...unit, switched: Object.fromEntries(switched) }
		: unit;
}

/** Adds what the rules of its army do for a unit, as abilities. */
export function addArmyRules(
	unit: BattleUnit,
	detachments: BattleDetachment[],
): BattleUnit {
	const abilities = getUnitArmyRules(unit, detachments).flatMap((rule) =>
		toAbilities(unit, rule, rule.source.id),
	);
	return abilities.length > 0
		? { ...unit, abilities: [...unit.abilities, ...abilities] }
		: unit;
}
