import { NO_DETACHMENTS } from "./detachments";
import { NO_SITUATION } from "./simulation";
import { NO_STRATAGEMS } from "./stratagems";
import type { Battle, Side } from "./types";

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

/** Takes one side from another fight, and leaves the other side as it was. */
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
	};
}
