import type { Detachment } from "@/catalogue/types";
import { countWounds } from "@/simulation/groups";
import { simulate } from "@/simulation/simulate";
import type { AttackType } from "@/simulation/types";
import { getPointsLost } from "./points";
import type { ListCandidate } from "./ranking";
import { EMPTY_BATTLE } from "./sides";
import { getFight } from "./simulation";
import type { Battle, BattleUnit, Side } from "./types";
import { combineUnits } from "./unit";

/** Fights are played out this often, which gets their averages right to about a percent. */
const RUNS = 2_000;
/** How often a unit is played out with each character, to find the best one. */
const PAIR_RUNS = 500;

/** What a unit of a list does to a unit of another one with one attack, on average. */
export interface Matchup {
	/** The attacking unit, by its place among the candidates. */
	candidate: number;
	/** The character that it does the most with, by its place among those that can join it, if it does more than alone. */
	character?: number;
	/** The share of the target that it destroys, by its wounds, so a model with half of them counts as half. */
	share: number;
	/** The points of the target that it destroys, or null if the price of the target isn't known. */
	points: number | null;
}

/** What a unit of a list does to one of the units of another one. */
export interface Pairing extends Matchup {
	/** The unit that it attacks, by its place among the targets. */
	target: number;
}

/** What the units can be compared by. */
export type Measure = "share" | "points";

/**
 * The battle that the units of a list are tried in against a unit of another one, still without an attacker. Both sides
 * are organised as their lists are, and nothing else is chosen, such as a stratagem.
 */
export function getMatchupBattle(
	defender: BattleUnit,
	detachments: Record<Side, Detachment[]>,
	attackType: AttackType,
): Battle {
	return { ...EMPTY_BATTLE, defender, detachments, attackType };
}

/**
 * Has each unit of a list attack the defender of a battle, as the list has it. One that the list attaches no character
 * to attacks together with the character of the list that adds the most damage, if any does. Those that can't hurt the
 * defender are left out.
 */
export function getMatchups(
	battle: Battle,
	candidates: ListCandidate[],
): Matchup[] {
	const { defender } = battle;
	if (!defender) return [];
	return candidates.flatMap(({ unit, characters }, candidate) => {
		const character = findCharacter(battle, { unit, characters });
		const matchup = {
			candidate,
			...(character !== undefined && { character }),
		};
		const fight = getFight({
			...battle,
			attacker: getMatchedAttacker(candidates, matchup),
		});
		if (!fight) return [];

		const result = simulate(fight, RUNS);
		if (result.damage.mean === 0) return [];
		return {
			...matchup,
			share: result.damage.mean / countWounds(fight.target.groups),
			points: getPointsLost(defender, result),
		};
	});
}

/** The character with which a unit does the most damage, by its place, if it does more than the unit alone. */
function findCharacter(
	battle: Battle,
	{ unit, characters }: ListCandidate,
): number | undefined {
	if (characters.length === 0) return undefined;
	const getDamage = (attacker: BattleUnit) => {
		const fight = getFight({ ...battle, attacker });
		return fight ? simulate(fight, PAIR_RUNS).damage.mean : 0;
	};
	const damage = characters.map((character) =>
		getDamage(combineUnits(unit, character)),
	);
	const most = Math.max(...damage);
	return most > getDamage(unit) ? damage.indexOf(most) : undefined;
}

/** The unit that a matchup is about, with its character. Null if it isn't one of these units. */
export function getMatchedAttacker(
	candidates: ListCandidate[],
	{ candidate, character }: Pick<Matchup, "candidate" | "character">,
): BattleUnit | null {
	const { unit, characters } = candidates[candidate] ?? {};
	const joined = character === undefined ? undefined : characters?.[character];
	if (!unit) return null;
	return joined ? combineUnits(unit, joined) : unit;
}

/** Everything that the units of a list do to those of another one, from what they do to each target. */
export function getPairings(matchups: Matchup[][]): Pairing[] {
	return matchups.flatMap((ofTarget, target) =>
		ofTarget.map((matchup) => ({ ...matchup, target })),
	);
}

/** The matchups in which the most is destroyed, such as those of the units that do the most to a target. */
export function getBestMatchups<T extends Matchup>(
	matchups: T[],
	measure: Measure,
	count: number,
): T[] {
	const getPoints = ({ points }: Matchup) => points ?? 0;
	return [...matchups]
		.sort((a, b) =>
			measure === "points"
				? getPoints(b) - getPoints(a) || b.share - a.share
				: b.share - a.share || getPoints(b) - getPoints(a),
		)
		.slice(0, count);
}
