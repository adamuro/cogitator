import { isFor } from "@/catalogue/keywords";
import type { Enhancement } from "@/catalogue/types";
import { getUnitArmyRules } from "./army-rules";
import {
	getHolders,
	getPartKeywords,
	isActive,
	keepSwitched,
	toAbilities,
	type UnitRule,
} from "./detachments";
import type {
	BattleDetachment,
	BattleEnhancement,
	BattlePart,
	BattleUnit,
} from "./types";

/** An enhancement that a unit can have, and the part that would have it. */
export interface EnhancementOption {
	enhancement: Enhancement;
	detachment: BattleDetachment;
	bearer: BattlePart;
}

/**
 * The enhancements of the army's detachments that a unit can have and that do something for it, for each of the
 * characters that can have them.
 */
export function getEnhancementOptions(
	unit: BattleUnit,
	detachments: BattleDetachment[],
): EnhancementOption[] {
	return detachments.flatMap((detachment) =>
		detachment.enhancements.flatMap((enhancement) =>
			findBearers(unit, detachments, enhancement)
				.map((bearer) => ({ enhancement, detachment, bearer }))
				.filter((option) => {
					const given = setEnhancement(unit, option);
					return (
						getEnhancementRules(given, detachments).length > 0 ||
						(enhancement.unlimited &&
							getUnitArmyRules(unit, detachments).some(
								({ ability }) => ability.alternative,
							))
					);
				}),
		),
	);
}

/**
 * The characters of a unit that can have an enhancement. Upgrades can be for other units too, which are then given to
 * the whole unit. Epic heroes can only have those that are for them by name, such as "VINDICARE ASSASSIN model only".
 */
function findBearers(
	unit: BattleUnit,
	detachments: BattleDetachment[],
	enhancement: Enhancement,
): BattlePart[] {
	const keywords = getPartKeywords(unit, detachments, enhancement);
	const own = ({ id }: BattlePart) => keywords.get(id) ?? [];
	const isOwn = (part: BattlePart) => isFor(enhancement, own(part));
	const isNamed = ({ name }: BattlePart) =>
		enhancement.keywords !== undefined && isFor(enhancement, [name]);
	const candidates = unit.parts.filter(
		(part) =>
			(!own(part).includes("EPIC HERO") || isNamed(part)) &&
			(enhancement.upgrade || own(part).includes("CHARACTER")),
	);
	if (enhancement.models) return candidates.filter(isOwn);
	if (!isFor(enhancement, unit.parts.flatMap(own))) return [];
	if (!enhancement.upgrade) return candidates;
	// The whole unit has it, whichever part it's named after.
	const bearer = candidates.find(isOwn) ?? candidates[0];
	return bearer ? [bearer] : [];
}

/** Gives a unit an enhancement, in place of the one that it had, or takes it away. */
export function setEnhancement(
	unit: BattleUnit,
	option: EnhancementOption | null,
): BattleUnit {
	const { enhancement: _, ...rest } = unit;
	if (!option) return rest;
	const { enhancement, detachment, bearer } = option;
	return {
		...rest,
		enhancement: {
			...enhancement,
			detachment: detachment.id,
			bearer: bearer.id,
		},
	};
}

/** Whether an option is the one that a unit has. */
export function isChosen(
	{ enhancement }: BattleUnit,
	option: EnhancementOption,
): boolean {
	return (
		enhancement?.id === option.enhancement.id &&
		enhancement.detachment === option.detachment.id &&
		enhancement.bearer === option.bearer.id
	);
}

/** What the enhancement of a unit does for it, and for which of its parts. */
export function getEnhancementRules(
	unit: BattleUnit,
	detachments: BattleDetachment[],
): UnitRule<BattleEnhancement>[] {
	const { enhancement } = unit;
	const bearer = unit.parts.find(({ id }) => id === enhancement?.bearer);
	if (!enhancement || !bearer) return [];

	const keywords = getPartKeywords(unit, detachments);
	return enhancement.abilities.flatMap((ability, index) => {
		const parts = getHolders(unit, ability, keywords, bearer);
		return parts.length > 0
			? {
					source: enhancement,
					index,
					ability,
					parts,
					active: isActive(enhancement, index),
				}
			: [];
	});
}

/** Adds what the enhancement of a unit does, as abilities of the unit or of its bearer. */
export function addEnhancement(
	unit: BattleUnit,
	detachments: BattleDetachment[],
): BattleUnit {
	const rules = getEnhancementRules(unit, detachments);
	const abilities = rules.flatMap((rule) =>
		toAbilities(unit, rule, rule.source.id),
	);
	return abilities.length > 0
		? { ...unit, abilities: [...unit.abilities, ...abilities] }
		: unit;
}

/**
 * Keeps the enhancement of a unit if it can still have it, with its latest rules, and takes it away otherwise, such
 * as when the army no longer has the detachment that it comes from.
 */
export function refreshEnhancement(
	unit: BattleUnit,
	detachments: BattleDetachment[],
): BattleUnit {
	const { enhancement } = unit;
	if (!enhancement) return unit;

	const option = getEnhancementOptions(unit, detachments).find((other) =>
		isChosen(unit, other),
	);
	const refreshed = setEnhancement(unit, option ?? null);
	if (refreshed.enhancement) {
		refreshed.enhancement = keepSwitched(refreshed.enhancement, enhancement);
	}
	return JSON.stringify(refreshed.enhancement) === JSON.stringify(enhancement)
		? unit
		: refreshed;
}
