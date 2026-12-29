import type {
	Ability,
	UncountedDetachmentRule,
	UncountedRule,
	Unit,
} from "@/catalogue/types";
import type { AttackType } from "@/simulation/types";
import { getHolders, getPartKeywords } from "./detachments";
import type { BattleDetachment, BattlePart, BattleUnit } from "./types";

/** What a unit does in a fight, which only some of the rules that aren't counted matter to. */
interface Role {
	side: Ability["side"];
	/** Missing for a defender that's attacked in both ways. */
	attackType?: AttackType;
	/** Whether other units attack the same target, which rules for other units could help. */
	hasOthers?: boolean;
}

/** Names the rules on the datasheets of a unit that can change its side of the fight, but that aren't counted. */
export function listUncountedAbilities(
	unit: BattleUnit,
	datasheets: ReadonlyMap<string, Unit>,
	role: Role,
): string[] {
	const rules = getDatasheets(unit, datasheets).flatMap(
		({ uncounted = [] }) => uncounted,
	);
	return listNames(rules, role);
}

/**
 * Names what the detachments of its army have for a unit that isn't counted either: their rules, and the enhancements
 * and stratagems that it could have.
 */
export function listUncountedRules(
	unit: BattleUnit,
	detachments: BattleDetachment[],
	datasheets: ReadonlyMap<string, Unit>,
	role: Role,
): string[] {
	const keywords = getPartKeywords(unit, detachments);
	const stratagems = new Set(
		getDatasheets(unit, datasheets).flatMap(({ stratagems }) => stratagems),
	);
	const canHaveEnhancements = ({ id }: BattlePart) => {
		const own = keywords.get(id) ?? [];
		return own.includes("CHARACTER") && !own.includes("EPIC HERO");
	};
	const isForUnit = (rule: UncountedDetachmentRule) => {
		if (rule.stratagem) return stratagems.has(rule.stratagem);
		const holders = getHolders(unit, rule, keywords);
		return holders.some(
			(part) => !rule.enhancement || canHaveEnhancements(part),
		);
	};
	const rules = detachments.flatMap(({ uncounted = [] }) =>
		uncounted.filter(isForUnit),
	);
	return listNames(rules, role);
}

/** The datasheets that a unit consists of, which custom units don't have. */
function getDatasheets(
	{ parts }: BattleUnit,
	datasheets: ReadonlyMap<string, Unit>,
): Unit[] {
	return parts.flatMap(({ id }) => datasheets.get(id) ?? []);
}

function listNames(
	rules: UncountedRule[],
	{ side, attackType, hasOthers }: Role,
): string[] {
	const names = rules
		.filter(
			(rule) =>
				rule.side === side &&
				(hasOthers || !rule.forOthers) &&
				(!attackType || !rule.attack || rule.attack === attackType),
		)
		.map(({ name }) => name);
	return [...new Set(names)];
}
