import type { Situation } from "@/simulation/types";
import { isBig } from "./engagement";
import { NO_SITUATION } from "./simulation";
import type { BattleUnit } from "./types";

/** Everything that's true of a fight: a unit that didn't move at all hasn't moved more than 3" either. */
export function getFacts(situation: Situation): Situation {
	return situation.stationary && !situation.steady
		? { ...situation, steady: true }
		: situation;
}

/** Switches a fact about a fight on or off, with what can't be true without it. */
export function toggleFact(
	situation: Situation,
	fact: keyof Situation,
): Situation {
	const isTrue = !getFacts(situation)[fact];
	return {
		...situation,
		[fact]: isTrue,
		...(fact === "steady" && !isTrue && { stationary: false }),
		...(fact === "attackerEngaged" && { engagedElsewhere: false }),
	};
}

/**
 * Fights that were saved before the app knew all of the facts get the ones that they don't have. Those didn't tell
 * either whether it's the attacker that's engaged or the target, which has to be a Monster or a Vehicle.
 */
export function fitSituation(
	saved: Situation & { engaged?: boolean },
	attacker: BattleUnit | null = null,
	defender: BattleUnit | null = null,
): Situation {
	const { engaged, ...situation } = saved;
	const isComplete = Object.keys(NO_SITUATION).every((fact) => fact in saved);
	if (isComplete && engaged === undefined) return saved;

	const isTarget =
		attacker?.parts.some(isBig) === false && defender?.parts.some(isBig);
	return {
		...NO_SITUATION,
		...situation,
		...(engaged && { [isTarget ? "targetEngaged" : "attackerEngaged"]: true }),
	};
}
