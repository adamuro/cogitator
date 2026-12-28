import type { Progress } from "@/simulation/progress";
import { simulateRepeats } from "@/simulation/repeats";
import { type SequenceResult, simulateSequence } from "@/simulation/sequence";
import { getRuns, MIN_RUNS, simulate } from "@/simulation/simulate";
import type { SimulationResult } from "@/simulation/types";
import { getAttackers, getAttacks } from "./attackers";
import type { Battle } from "./types";

/** What comes out of a fight, which is all that the page shows of it: for one attacker, or for several. */
export type Played =
	| {
			result: SimulationResult;
			/** Null if it takes too many activations like this one to destroy the unit. */
			repeats: Progress | null;
	  }
	| {
			sequence: SequenceResult;
			/** What each of the units does on its own, or null for one that can't attack. */
			alone: (SimulationResult | null)[];
	  };

/** The fight of a link that the server has opened, so that its page doesn't have to wait for the units. */
export interface OpenedFight {
	battle: Battle;
	/** Null if the server didn't play it out, which the browser then does. */
	played: Played | null;
}

/**
 * Plays out a fight on the server, with the same numbers as in the browser. Returns null if nothing can happen. Anyone
 * with a link can have the server play out its fight, so a fight that's too big to play out quickly even the fewest
 * times is left to the browser.
 */
export function playOut(battle: Battle): Played | null {
	const attackers = getAttackers(getAttacks(battle));
	const fights = attackers.flatMap((attacker) => attacker?.fight ?? []);
	const [fight] = fights;
	if (!fight) return null;
	// The more units attack, the longer it takes to see where the defender needs what only works against one of them.
	if (getRuns(fights, undefined, fights.length) <= MIN_RUNS) return null;

	if (attackers.length === 1) {
		const result = simulate(fight);
		return { result, repeats: simulateRepeats(fight, result) };
	}
	return {
		sequence: simulateSequence(attackers),
		alone: attackers.map((attacker) => attacker && simulate(attacker.fight)),
	};
}

/** What happens to the target in the end, however many units attack it. */
export function getTotal(played: Played): SimulationResult {
	return "result" in played ? played.result : played.sequence.total;
}
