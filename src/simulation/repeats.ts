import { Activation } from "./activation";
import { attackWith } from "./attack";
import { createRandom } from "./dice";
import { countWounds } from "./groups";
import { type Progress, ProgressRecorder } from "./progress";
import { type ResolvedWeapon, resolveAttack } from "./resolve";
import { getRuns, SEED } from "./simulate";
import type { Fight, SimulationResult } from "./types";
import { DefendingUnit } from "./unit";

const RUNS = 5_000;
const MIN_REPEATS = 3;
const MAX_REPEATS = 10;

/** How many activations like this one it takes on average to destroy the unit. */
export function getActivationsNeeded(
	{ target }: Fight,
	{ damage }: SimulationResult,
): number {
	return countWounds(target.groups) / damage.mean;
}

/** Plays out several activations like this one in a row. It's null if that would take too many of them. */
export function simulateRepeats(
	fight: Fight,
	result: SimulationResult,
): Progress | null {
	const needed = getActivationsNeeded(fight, result);
	if (needed > MAX_REPEATS) return null;

	const random = createRandom(SEED);
	const getActivation = createResolver(fight);
	const repeats = Math.min(
		MAX_REPEATS,
		Math.max(MIN_REPEATS, Math.ceil(needed * 1.5)),
	);
	const runs = getRuns(fight, RUNS, repeats);
	const recorder = new ProgressRecorder(repeats);

	for (let run = 0; run < runs; run++) {
		const unit = new DefendingUnit(fight.target.groups);
		for (let repeat = 0; repeat < repeats; repeat++) {
			const { weapons, activation } = getActivation(unit.modelsLeft);
			activation.reset();
			for (const weapon of weapons) {
				if (!unit.isDestroyed) attackWith(weapon, unit, activation, random);
			}
			recorder.add(repeat, unit);
		}
	}

	// The first activation is already known from more fights.
	const { destroyed, slain, damage } = recorder.getProgress(runs);
	return {
		destroyed: [result.destroyed, ...destroyed.slice(1)],
		slain: [result.slain, ...slain.slice(1)],
		damage: [result.damage, ...damage.slice(1)],
	};
}

/**
 * Blast weapons get worse when there are fewer models left, so this resolves the weapons again. Each activation
 * gets what can only be used a few times in it again.
 */
function createResolver(fight: Fight) {
	const known = new Map<
		number,
		{ weapons: ResolvedWeapon[]; activation: Activation }
	>();

	return (models: number) => {
		const found = known.get(models);
		if (found) return found;

		const weapons = resolveAttack(fight, models);
		const resolved = {
			weapons,
			activation: new Activation(weapons, fight.target.groups),
		};
		known.set(models, resolved);
		return resolved;
	};
}
