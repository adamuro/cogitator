import type { Detachment } from "@/catalogue/types";
import { keepSwitchedOf, NO_DETACHMENTS } from "./detachments";
import { getAttackType, NO_SITUATION } from "./simulation";
import { isCore, NO_STRATAGEMS } from "./stratagems";
import type { Battle, BattleDetachment, BattleUnit, Side } from "./types";

export const EMPTY_BATTLE: Battle = {
	attacker: null,
	defender: null,
	attackType: "ranged",
	situation: NO_SITUATION,
	stratagems: NO_STRATAGEMS,
	detachments: NO_DETACHMENTS,
};

/** A fight with just one side: the unit, and everything else that the player chose in its panel. */
export function getSide(battle: Battle, side: Side): Battle {
	return replaceSide(EMPTY_BATTLE, battle, side);
}

/** Takes one side from another fight, with every attacker if it's theirs, and leaves the other side as it was. */
export function replaceSide(battle: Battle, other: Battle, side: Side): Battle {
	const [attacking, defending] =
		side === "attacker" ? [other, battle] : [battle, other];
	return {
		attacker: attacking.attacker,
		defender: defending.defender,
		// The attacker's panel has the type of attack and every fact about the fight, besides those about the target.
		attackType: attacking.attackType,
		situation: {
			...attacking.situation,
			cover: defending.situation.cover,
			targetEngaged: defending.situation.targetEngaged,
		},
		stratagems: {
			attacker: attacking.stratagems.attacker,
			defender: defending.stratagems.defender,
		},
		detachments: {
			attacker: attacking.detachments.attacker,
			defender: defending.detachments.defender,
		},
		...(attacking.others && { others: attacking.others }),
	};
}

/** Whether a unit is another one than before. One that a character joins or leaves is still the same. */
export function isNewUnit(
	unit: BattleUnit,
	before: BattleUnit | null,
): boolean {
	const main = before?.parts[0]?.id;
	return !unit.parts.some(({ id }) => id === main);
}

/** Puts a unit on a side. A new one starts without a stratagem, and attacks in the way that it's better at. */
export function setUnit(battle: Battle, side: Side, unit: BattleUnit): Battle {
	const before = battle[side];
	const isSameMain = unit.parts[0]?.id === before?.parts[0]?.id;
	return {
		...battle,
		[side]: unit,
		...(side === "attacker" &&
			!isSameMain && { attackType: getAttackType(unit) }),
		...(isNewUnit(unit, before) && {
			stratagems: { ...battle.stratagems, [side]: null },
		}),
	};
}

/** Organises the army of a side in other detachments. It can then only use core stratagems and those of its own. */
export function organise(
	battle: Battle,
	side: Side,
	chosen: BattleDetachment[],
): Battle {
	const used = battle.stratagems[side];
	const isUsable =
		!used ||
		isCore(used) ||
		chosen.length === 0 ||
		chosen.some(({ id }) => id === used.detachment);
	return {
		...battle,
		detachments: { ...battle.detachments, [side]: chosen },
		...(!isUsable && { stratagems: { ...battle.stratagems, [side]: null } }),
	};
}

/**
 * Organises the army of a side in the detachments of a list that a unit comes from. Those that it had already keep the
 * rules that the player switched.
 */
export function organiseAsList(
	battle: Battle,
	side: Side,
	detachments: Detachment[],
): Battle {
	return organise(
		battle,
		side,
		keepSwitchedOf(detachments, battle.detachments[side]),
	);
}
