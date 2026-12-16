import type { Situation } from "@/simulation/types";
import { NO_SITUATION } from "./simulation";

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
	};
}

/** Fights that were saved before the app knew all of the facts get the ones that they don't have. */
export function fitSituation(situation: Situation): Situation {
	return Object.keys(NO_SITUATION).every((fact) => fact in situation)
		? situation
		: { ...NO_SITUATION, ...situation };
}
