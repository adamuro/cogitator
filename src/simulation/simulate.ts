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

/** The steps that are counted for each weapon, apart from the slain models. */
const WEAPON_STEPS = [
	"attacks",
	"hits",
	"wounds",
	"unsaved",
	"damage",
	"wasted",
] as const;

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
	const random = createRandom(SEED);
	const resolved = attack.weapons.map((weapon) =>
		resolveWeapon(weapon, attack.situation, target),
	);
	const ids = [...new Set(attack.weapons.map(({ id }) => id))];
	const weapons = ids.map((id) => ({
		id,
		attacks: new Tally(),
		hits: new Tally(),
		wounds: new Tally(),
		unsaved: new Tally(),
		damage: new Tally(),
		wasted: new Tally(),
		slain: new Tally(),
		idle: 0,
	}));
	// Where each weapon is summarised, by its place among the weapons.
	const places = attack.weapons.map(({ id }) => ids.indexOf(id));
	const activation = new Activation(resolved, target.groups);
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

		const sums = weapons.map(() => ({
			attacks: 0,
			hits: 0,
			wounds: 0,
			unsaved: 0,
			damage: 0,
			wasted: 0,
			slain: 0,
			started: false,
		}));
		for (const [index, weapon] of resolved.entries()) {
			const place = places[index] ?? 0;
			const sum = sums[place];
			const summary = weapons[place];
			if (!sum || !summary) continue;
			// A weapon is idle if the target was destroyed before its first share attacked.
			if (!sum.started && unit.isDestroyed) summary.idle++;
			sum.started = true;

			const slainBefore = unit.modelsLost;
			const result = attackWith(weapon, unit, activation, random);
			for (const step of WEAPON_STEPS) sum[step] += result[step];
			sum.slain += unit.modelsLost - slainBefore;
			total.attacks += result.attacks;
			total.hits += result.hits;
			total.wounds += result.wounds;
			total.unsaved += result.unsaved;
		}
		for (const [index, weapon] of weapons.entries()) {
			const sum = sums[index];
			if (!sum) continue;
			for (const step of WEAPON_STEPS) weapon[step].add(sum[step]);
			weapon.slain.add(sum.slain);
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
			id: weapon.id,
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
