import { Activation } from "./activation";
import { attackWith } from "./attack";
import { createRunDice } from "./dice";
import { type Progress, ProgressRecorder } from "./progress";
import { Recorder } from "./recorder";
import { type ResolvedWeapon, resolveAttack } from "./resolve";
import { getRuns, SEED } from "./simulate";
import type { Fight, SimulationResult } from "./types";
import { DefendingUnit } from "./unit";

/** One of several units that attack the same target. */
export interface Attacker {
	fight: Fight;
	/**
	 * The fight without what the defender can only use against one of the units, such as Armour of Contempt. Missing if
	 * the defender uses nothing like that against this one.
	 */
	unguarded?: Fight;
}

/** What happens to the target while several units attack it, one after the other. */
export interface SequenceResult {
	/** The whole attack, with the units in place of weapons. Their ids are their places in the order. */
	total: SimulationResult;
	/** What has happened once each of the units has attacked. */
	after: Progress;
	/** The places of the units that the defender uses what only works against one of them for. */
	guarded: number[];
}

/** The fight of each unit in the order in which they attack, or null for one that can't attack. */
type Fights = (Fight | null)[];

/** How often the attack is played out to see where the defender gains the most. */
const TRIAL_RUNS = 1_000;

/**
 * Plays out the attack of several units many times. Each of them attacks what the ones before have left, and once the
 * target is destroyed, the others don't attack it any more. What the defender can only use a few times has to last for
 * all of them.
 * @param attackers In the order in which they attack. A unit that can't attack is null.
 */
export function simulateSequence(
	attackers: (Attacker | null)[],
	wanted?: number,
): SequenceResult {
	const guarded = chooseGuarded(attackers);
	const fights = pickFights(attackers, guarded);
	return { ...play(fights, getRuns(withoutNull(fights), wanted)), guarded };
}

/**
 * Chooses the units that the defender uses what only works against one of them for. It can do that once while they
 * shoot and once while they fight, and does it where it loses the fewest wounds that way in the end. Of units that
 * attack alike it's the first.
 */
function chooseGuarded(attackers: (Attacker | null)[]): number[] {
	const guarded: number[] = [];
	for (const type of ["ranged", "melee"] as const) {
		const places = new Map<string, number>();
		for (const [place, attacker] of attackers.entries()) {
			if (!attacker?.unguarded) continue;
			const key = JSON.stringify(attacker.fight.attack);
			const isOfType = attacker.fight.attack.weapons[0]?.type === type;
			if (isOfType && !places.has(key)) places.set(key, place);
		}
		const [best] = [...places.values()]
			.map((place) => {
				if (places.size === 1) return { place, lost: 0 };
				const fights = pickFights(attackers, [...guarded, place]);
				const runs = getRuns(withoutNull(fights), TRIAL_RUNS, places.size);
				return { place, lost: play(fights, runs).total.damage.mean };
			})
			.sort((a, b) => a.lost - b.lost);
		if (best) guarded.push(best.place);
	}
	return guarded;
}

/** The fight of each unit, with what only works against one of them just for those that it's used against. */
function pickFights(attackers: (Attacker | null)[], guarded: number[]): Fights {
	return attackers.map((attacker, place) =>
		attacker?.unguarded && !guarded.includes(place)
			? attacker.unguarded
			: (attacker?.fight ?? null),
	);
}

function withoutNull(fights: Fights): Fight[] {
	return fights.filter((fight) => fight !== null);
}

function play(fights: Fights, runs: number): Omit<SequenceResult, "guarded"> {
	// They all attack the same models.
	const groups = withoutNull(fights)[0]?.target.groups ?? [];
	const getActivation = createResolver(fights);
	const recorder = new Recorder(
		fights.map((_, place) => String(place)),
		groups,
	);
	const progress = new ProgressRecorder(fights.length);
	const getDice = createRunDice(SEED);

	for (let run = 0; run < runs; run++) {
		const random = getDice();
		const unit = new DefendingUnit(groups);
		let before: Activation | undefined;
		for (const place of fights.keys()) {
			const turn = unit.isDestroyed
				? null
				: getActivation(place, unit.modelsLeft);
			if (turn) {
				turn.activation.reset(before);
				before = turn.activation;
				for (const weapon of turn.weapons) {
					const result = attackWith(weapon, unit, turn.activation, random);
					recorder.add(place, result, unit);
				}
			}
			progress.add(place, unit);
		}
		recorder.finish(unit);
	}
	return { total: recorder.getResult(), after: progress.getProgress(runs) };
}

/** The weapons of a unit, and what both sides can use while it attacks. */
interface Turn {
	weapons: ResolvedWeapon[];
	activation: Activation;
}

/**
 * Resolves the weapons of each unit against the models that are left once it attacks. What the units after it do then is
 * taken to be what they would do to the same models.
 */
function createResolver(fights: Fights) {
	const resolved = fights.map((): ResolvedWeapon[][] => []);
	const turns = fights.map((): Turn[] => []);

	const resolve = (place: number, models: number) => {
		const fight = fights[place];
		const known = resolved[place];
		if (!fight || !known) return [];
		known[models] ??= resolveAttack(fight, models);
		return known[models];
	};

	return (place: number, models: number): Turn | null => {
		const fight = fights[place];
		const known = turns[place];
		if (!fight || !known) return null;
		if (!known[models]) {
			const weapons = resolve(place, models);
			const later = fights.flatMap((_, other) =>
				other > place ? resolve(other, models) : [],
			);
			known[models] = {
				weapons,
				activation: new Activation(weapons, fight.target.groups, later),
			};
		}
		return known[models];
	};
}
