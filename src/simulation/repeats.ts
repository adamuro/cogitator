import { Activation } from "./activation";
import { attackWith } from "./attack";
import { createRandom } from "./dice";
import { countWounds } from "./groups";
import { type ResolvedWeapon, resolveWeapon } from "./resolve";
import { getRuns, SEED } from "./simulate";
import { Tally } from "./tally";
import type { Distribution, Fight, SimulationResult } from "./types";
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

/** What happens over one, two and more activations like this one. Each list starts with the first. */
export interface Repeats {
	/** The chance that the unit is destroyed by then. */
	destroyed: number[];
	/** The models slain since the first activation. */
	slain: Distribution[];
	/** The wounds lost since the first activation. */
	damage: Distribution[];
}

/** Plays out several activations like this one in a row. It's null if that would take too many of them. */
export function simulateRepeats(
	fight: Fight,
	result: SimulationResult,
): Repeats | null {
	const needed = getActivationsNeeded(fight, result);
	if (needed > MAX_REPEATS) return null;

	const random = createRandom(SEED);
	const getActivation = createResolver(fight);
	const repeats = Math.min(
		MAX_REPEATS,
		Math.max(MIN_REPEATS, Math.ceil(needed * 1.5)),
	);
	const runs = getRuns(fight, RUNS, repeats);
	const destroyed = Array.from({ length: repeats }, () => 0);
	const slain = Array.from({ length: repeats }, () => new Tally());
	const damage = Array.from({ length: repeats }, () => new Tally());

	for (let run = 0; run < runs; run++) {
		const unit = new DefendingUnit(fight.target.groups);
		for (let repeat = 0; repeat < repeats; repeat++) {
			const { weapons, activation } = getActivation(unit.modelsLeft);
			activation.reset();
			for (const weapon of weapons) {
				if (!unit.isDestroyed) attackWith(weapon, unit, activation, random);
			}
			slain[repeat]?.add(unit.modelsLost);
			damage[repeat]?.add(unit.woundsLost);
			if (unit.isDestroyed) {
				destroyed[repeat] = (destroyed[repeat] ?? 0) + 1;
			}
		}
	}

	// The first activation is already known from more fights.
	const getLater = (tallies: Tally[]) =>
		tallies.slice(1).map((tally) => tally.getDistribution());
	return {
		destroyed: [
			result.destroyed,
			...destroyed.slice(1).map((count) => count / runs),
		],
		slain: [result.slain, ...getLater(slain)],
		damage: [result.damage, ...getLater(damage)],
	};
}

/**
 * Blast weapons get worse when there are fewer models left, so this resolves the weapons again. Each activation
 * gets what can only be used a few times in it again.
 */
function createResolver({ attack, target }: Fight) {
	const known = new Map<
		number,
		{ weapons: ResolvedWeapon[]; activation: Activation }
	>();

	return (models: number) => {
		const found = known.get(models);
		if (found) return found;

		const weapons = attack.weapons.map((weapon) =>
			resolveWeapon(weapon, attack.situation, {
				...target,
				groups: target.groups.map((group, index) => ({
					...group,
					models: index === 0 ? models : 0,
				})),
			}),
		);
		const resolved = {
			weapons,
			activation: new Activation(weapons, target.groups),
		};
		known.set(models, resolved);
		return resolved;
	};
}
