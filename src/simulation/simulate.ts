import { Activation } from "./activation";
import { attackWith } from "./attack";
import { averageDice, createRandom, isDice, parseDice } from "./dice";
import { resolveWeapon } from "./resolve";
import { Tally } from "./tally";
import type { Fight, SimulationResult } from "./types";
import { DefendingUnit } from "./unit";

const DEFAULT_RUNS = 10_000;
export const SEED = 40_000;

/** About this many attacks take half a second. Huge fights are played out fewer times. */
const MAX_ATTACKS = 4_000_000;
export const MIN_RUNS = 500;

/** Returns how often a fight can be played out, so that even absurd numbers of attacks don't take long. */
export function getRuns(
	{ attack }: Fight,
	wanted = DEFAULT_RUNS,
	activations = 1,
): number {
	const attacks = attack.weapons.reduce(
		(sum, { count, profile }) =>
			sum +
			count *
				(isDice(profile.attacks) ? averageDice(parseDice(profile.attacks)) : 1),
		0,
	);
	const affordable = Math.floor(MAX_ATTACKS / (attacks * activations || 1));
	return Math.min(wanted, Math.max(MIN_RUNS, affordable));
}

/** Plays out the same activation many times and summarises what happened. */
export function simulate(
	fight: Fight,
	wanted = DEFAULT_RUNS,
): SimulationResult {
	const { attack, target } = fight;
	const runs = getRuns(fight, wanted);
	const random = createRandom(SEED);
	const weapons = attack.weapons.map((weapon) => ({
		resolved: resolveWeapon(weapon, attack.situation, target),
		attacks: new Tally(),
		hits: new Tally(),
		wounds: new Tally(),
		unsaved: new Tally(),
		damage: new Tally(),
		wasted: new Tally(),
		slain: new Tally(),
		idle: 0,
	}));
	const activation = new Activation(weapons.map(({ resolved }) => resolved));
	const groups = target.groups.map((group) => ({
		group,
		slain: new Tally(),
		damage: new Tally(),
	}));
	// What all weapons together did in each step before the damage.
	const totals = {
		attacks: new Tally(),
		hits: new Tally(),
		wounds: new Tally(),
		unsaved: new Tally(),
	};
	const slain = new Tally();
	const damage = new Tally();
	let destroyed = 0;

	for (let run = 0; run < runs; run++) {
		const unit = new DefendingUnit(target.groups);
		const total = { attacks: 0, hits: 0, wounds: 0, unsaved: 0 };
		activation.reset();

		for (const weapon of weapons) {
			if (unit.isDestroyed) weapon.idle++;

			const slainBefore = unit.modelsLost;
			const result = attackWith(weapon.resolved, unit, activation, random);
			weapon.attacks.add(result.attacks);
			weapon.hits.add(result.hits);
			weapon.wounds.add(result.wounds);
			weapon.unsaved.add(result.unsaved);
			weapon.damage.add(result.damage);
			weapon.wasted.add(result.wasted);
			weapon.slain.add(unit.modelsLost - slainBefore);
			total.attacks += result.attacks;
			total.hits += result.hits;
			total.wounds += result.wounds;
			total.unsaved += result.unsaved;
		}
		totals.attacks.add(total.attacks);
		totals.hits.add(total.hits);
		totals.wounds.add(total.wounds);
		totals.unsaved.add(total.unsaved);

		for (const [index, result] of groups.entries()) {
			const lost = unit.getLosses(index);
			result.slain.add(lost.models);
			result.damage.add(lost.wounds);
		}
		slain.add(unit.modelsLost);
		damage.add(unit.woundsLost);
		if (unit.isDestroyed) destroyed++;
	}

	return {
		runs,
		attacks: totals.attacks.getDistribution(),
		hits: totals.hits.getDistribution(),
		wounds: totals.wounds.getDistribution(),
		unsaved: totals.unsaved.getDistribution(),
		slain: slain.getDistribution(),
		damage: damage.getDistribution(),
		destroyed: destroyed / runs,
		weapons: weapons.map((weapon) => ({
			id: weapon.resolved.id,
			attacks: weapon.attacks.getDistribution(),
			hits: weapon.hits.getDistribution(),
			wounds: weapon.wounds.getDistribution(),
			unsaved: weapon.unsaved.getDistribution(),
			damage: weapon.damage.getDistribution(),
			wasted: weapon.wasted.getDistribution(),
			slain: weapon.slain.getDistribution(),
			idle: weapon.idle / runs,
		})),
		groups: groups.map((result) => ({
			id: result.group.id,
			models: result.group.models,
			wounds: result.group.wounds,
			slain: result.slain.getDistribution(),
			damage: result.damage.getDistribution(),
		})),
	};
}
