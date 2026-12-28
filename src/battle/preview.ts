import { describeTypes, getAttacks, nameAttackers } from "./attackers";
import {
	formatChance,
	formatNumber,
	formatResult,
	getOutcomes,
	type Outcome,
} from "./outcome";
import { getTotal, type OpenedFight } from "./played";
import { getPoints, getPointsLost } from "./points";
import { getUnitName } from "./unit";

/** What a link to a fight shows before it's opened: who fights whom, and how the fight usually ends. */
export interface FightPreview {
	/** The unit that attacks, or all of them. */
	attacker: string;
	defender: string;
	/** How they attack, such as "Shooting". */
	type: string;
	/** The result, measured the way that the app shows it first. */
	outcome: Outcome;
	/** The chance that the defending unit is destroyed. */
	destroyed: number;
	/** What the defending unit costs, and how much of that it loses on average. Null if that isn't known. */
	points: { total: number; lost: number } | null;
}

/** Sums up a fight for its preview. Returns null if the server didn't play it out. */
export function previewFight({
	battle,
	played,
}: OpenedFight): FightPreview | null {
	const { defender } = battle;
	if (!defender || !played) return null;

	const attacks = getAttacks(battle);
	const result = getTotal(played);
	const [outcome] = getOutcomes(result);
	if (!outcome) return null;

	const total = getPoints(defender);
	const lost = getPointsLost(defender, result);
	return {
		attacker: nameAttackers(attacks),
		defender: getUnitName(defender),
		type: describeTypes(attacks),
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
	type,
	outcome: { noun, verb, mean, total },
	destroyed,
	points,
}: FightPreview): string {
	const average = `${type}: ${formatNumber(mean)} of ${formatResult(total, noun, verb)} on average.`;
	const destruction = `destroyed ${formatChance(destroyed)} of the time`;
	return points
		? `${average} The defender loses ${points.lost.toFixed(0)} of its ${points.total} points, and is ${destruction}.`
		: `${average} The defender is ${destruction}.`;
}
