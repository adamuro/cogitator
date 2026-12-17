import { Activation } from "./activation";
import { attackWith } from "./attack";
import { averageDice, createRunDice, isDice, parseDice } from "./dice";
import { Recorder } from "./recorder";
import { resolveAttack } from "./resolve";
import type { Fight, SimulationResult } from "./types";
import { DefendingUnit } from "./unit";

const DEFAULT_RUNS = 10_000;
export const SEED = 40_000;

/** About this many attacks take half a second. Huge fights are played out fewer times. */
const MAX_ATTACKS = 4_000_000;
export const MIN_RUNS = 500;

/**
 * Returns how often a fight can be played out, or several that belong together, so that even absurd numbers of attacks
 * don't take long.
 */
export function getRuns(
	fights: Fight | Fight[],
	wanted = DEFAULT_RUNS,
	activations = 1,
): number {
	const attacks = [fights]
		.flat()
		.flatMap(({ attack }) => attack.weapons)
		.reduce(
			(sum, { count, profile }) =>
				sum +
				count *
					(isDice(profile.attacks)
						? averageDice(parseDice(profile.attacks))
						: 1),
			0,
		);
	const affordable = Math.floor(MAX_ATTACKS / (attacks * activations || 1));
	return Math.min(wanted, Math.max(MIN_RUNS, affordable));
}

/**
 * Plays out the same activation many times and summarises what happened. Shares of one weapon, which have
 * its id, are summarised together.
 */
export function simulate(
	fight: Fight,
	wanted = DEFAULT_RUNS,
): SimulationResult {
	const { attack, target } = fight;
	const runs = getRuns(fight, wanted);
	const getDice = createRunDice(SEED);
	const weapons = resolveAttack(fight);
	const activation = new Activation(weapons, target.groups);
	const ids = [...new Set(attack.weapons.map(({ id }) => id))];
	// Where each weapon is summarised, by its place among the weapons.
	const places = attack.weapons.map(({ id }) => ids.indexOf(id));
	const recorder = new Recorder(ids, target.groups);

	for (let run = 0; run < runs; run++) {
		const random = getDice();
		const unit = new DefendingUnit(target.groups);
		activation.reset();
		for (const [index, weapon] of weapons.entries()) {
			const result = attackWith(weapon, unit, activation, random);
			recorder.add(places[index] ?? 0, result, unit);
		}
		recorder.finish(unit);
	}
	return recorder.getResult();
}
