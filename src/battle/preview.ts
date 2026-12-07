import { MIN_RUNS, getRuns, simulate } from "@/simulation/simulate";
import type { AttackType } from "@/simulation/types";
import { ATTACK_TYPES } from "./describe";
import {
	type Outcome,
	formatChance,
	formatNumber,
	formatResult,
	getOutcomes,
} from "./outcome";
import { getPoints, getPointsLost } from "./points";
import { getFight } from "./simulation";
import type { Battle } from "./types";
import { getUnitName } from "./unit";

/** What a link to a fight shows before it's opened: who fights whom, and how the fight usually ends. */
export interface FightPreview {
	attacker: string;
	defender: string;
	attackType: AttackType;
	/** The result, measured the way that the app shows it first. */
	outcome: Outcome;
	/** The chance that the defending unit is destroyed. */
	destroyed: number;
	/** What the defending unit costs, and how much of that it loses on average. Null if that isn't known. */
	points: { total: number; lost: number } | null;
}

/**
 * Plays out a fight the way the app does, for its preview. Returns null if nothing can happen. Anyone with
 * a link can have the server play out its fight, so a fight that's too big to play out quickly even the
 * fewest times is left out too.
 */
export function previewFight(battle: Battle): FightPreview | null {
	const { attacker, defender, attackType } = battle;
	const fight = getFight(battle);
	if (!attacker || !defender || !fight || getRuns(fight) <= MIN_RUNS) {
		return null;
	}

	const result = simulate(fight);
	const [outcome] = getOutcomes(result);
	if (!outcome) return null;

	const total = getPoints(defender);
	const lost = getPointsLost(defender, result);
	return {
		attacker: getUnitName(attacker),
		defender: getUnitName(defender),
		attackType,
		outcome,
		destroyed: result.destroyed,
		points: total !== null && lost !== null ? { total, lost } : null,
	};
}

/** Returns texts such as "Intercessor Squad vs Boyz". */
export function getMatchup({ attacker, defender }: FightPreview): string {
	return `${attacker} vs ${defender}`;
}

/**
 * Sums up the result in a few words, such as "Shooting: 1.9 of 10 models slain on average. The defender
 * loses 13 of its 85 points, and is destroyed 2% of the time."
 */
export function describeResult({
	attackType,
	outcome: { noun, verb, mean, total },
	destroyed,
	points,
}: FightPreview): string {
	const average = `${ATTACK_TYPES[attackType]}: ${formatNumber(mean)} of ${formatResult(total, noun, verb)} on average.`;
	const destruction = `destroyed ${formatChance(destroyed)} of the time`;
	return points
		? `${average} The defender loses ${points.lost.toFixed(0)} of its ${points.total} points, and is ${destruction}.`
		: `${average} The defender is ${destruction}.`;
}
