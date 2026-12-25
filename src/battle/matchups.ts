import type { Detachment } from "@/catalogue/types";
import { countWounds } from "@/simulation/groups";
import { simulate } from "@/simulation/simulate";
import type { AttackType, SimulationResult } from "@/simulation/types";
import { addAttack, MAX_ATTACKERS, setAttacks } from "./attackers";
import { formatChance } from "./outcome";
import { getPointsLost } from "./points";
import type { ListCandidate, ListedUnit } from "./ranking";
import { EMPTY_BATTLE } from "./sides";
import { getFight } from "./simulation";
import type { Battle, BattleUnit, Side } from "./types";
import { combineUnits } from "./unit";

/** Fights are played out this often, which gets their averages right to about a percent. */
const RUNS = 2_000;
/** How often a unit is played out with each character, to find the best one. */
const PAIR_RUNS = 500;

/** How much of a target an attack destroys on average. */
export interface Destroyed {
	/** The share of its wounds, so a model with half of them counts as half. */
	share: number;
	/** Its points, or null if its price isn't known. */
	points: number | null;
}

/** What a unit of a list does to a unit of another one with one attack. */
export interface Matchup extends Destroyed {
	/** The attacking unit, by its place among the candidates. */
	candidate: number;
	/**
	 * The characters that it does more with than alone, by their places among those that can join it. The first one is
	 * the one that it does the most with, and attacks together with it.
	 */
	characters: number[];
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
	return candidates.flatMap((listed, candidate) => {
		const matchup = { candidate, characters: rankCharacters(battle, listed) };
		const fight = getFight({
			...battle,
			attacker: getMatchedAttacker(candidates, matchup),
		});
		if (!fight) return [];

		const result = simulate(fight, RUNS);
		if (result.damage.mean === 0) return [];
		return { ...matchup, ...getDestroyed(defender, result) };
	});
}

/** How much of a target is destroyed by an attack, or by several of them. */
export function getDestroyed(
	target: BattleUnit,
	result: SimulationResult,
): Destroyed {
	return {
		share: result.damage.mean / countWounds(result.groups),
		points: getPointsLost(target, result),
	};
}

/** Returns how much is destroyed in a measure: the share of the wounds, such as "45%", or the points, such as "38". */
export function formatDestroyed(
	{ share, points }: Destroyed,
	measure: Measure,
): string {
	if (measure === "share") return formatChance(share);
	if (points === null) return "–";
	return points < 0.5 ? "<1" : `${Math.round(points)}`;
}

/** The characters with which a unit does more damage than alone, by their places, the best one first. */
function rankCharacters(
	battle: Battle,
	{ unit, characters }: ListCandidate,
): number[] {
	if (characters.length === 0) return [];
	const getDamage = (attacker: BattleUnit) => {
		const fight = getFight({ ...battle, attacker });
		return fight ? simulate(fight, PAIR_RUNS).damage.mean : 0;
	};
	const alone = getDamage(unit);
	return characters
		.map((character, place) => ({
			place,
			damage: getDamage(combineUnits(unit, character)),
		}))
		.filter(({ damage }) => damage > alone)
		.sort((a, b) => b.damage - a.damage)
		.map(({ place }) => place);
}

/** The character that joins the unit of a matchup, if any does. */
export function getMatchedCharacter(
	candidates: ListCandidate[],
	{ candidate, characters: [best] }: Pick<Matchup, "candidate" | "characters">,
): BattleUnit | undefined {
	return best === undefined
		? undefined
		: candidates[candidate]?.characters[best];
}

/** The unit that a matchup is about, with its character. Null if it isn't one of these units. */
export function getMatchedAttacker(
	candidates: ListCandidate[],
	matchup: Pick<Matchup, "candidate" | "characters">,
): BattleUnit | null {
	const unit = candidates[matchup.candidate]?.unit;
	const character = getMatchedCharacter(candidates, matchup);
	if (!unit) return null;
	return character ? combineUnits(unit, character) : unit;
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

/** A unit that the player picked to attack a target together with others, with the characters that help it. */
export interface PickedUnit extends Pick<Matchup, "candidate" | "characters"> {
	type: AttackType;
}

/** The units that the player picked to attack the same target, in the order in which they did. */
export interface Picked {
	/** The target, by its place. */
	target: number;
	units: PickedUnit[];
}

/** How many units of a pairing are picked to attack its target like this. */
export function countPicked(
	picked: Picked | null,
	{ candidate, target }: Pairing,
	type: AttackType,
): number {
	if (picked?.target !== target) return 0;
	return picked.units.filter(
		(unit) => unit.candidate === candidate && unit.type === type,
	).length;
}

/**
 * Picks the unit of a pairing to attack its target together with those that are picked already, or one more like it as
 * long as the list has another one. Then none of them is any more. Those that are picked against another target make
 * way. Null if nothing is left.
 * @param count How many of the unit the list has.
 */
export function pick(
	picked: Picked | null,
	{ candidate, characters, target }: Pairing,
	type: AttackType,
	count: number,
): Picked | null {
	const before = picked?.target === target ? picked.units : [];
	const others = before.filter(
		(unit) => unit.candidate !== candidate || unit.type !== type,
	);
	const hasMore =
		before.length - others.length < count && before.length < MAX_ATTACKERS;
	const units = hasMore ? [...before, { candidate, characters, type }] : others;
	return units.length > 0 ? { target, units } : null;
}

/**
 * The fight in which the units that the player picked attack the target one after the other, those that shoot before
 * those that fight.
 */
export function joinPicked(
	battle: Battle,
	candidates: (ListedUnit & ListCandidate)[],
	units: PickedUnit[],
): Battle {
	const characters = assignCharacters(candidates, units);
	const attacks = units.reduce<Battle[]>(
		(before, { candidate, type }, index) => {
			const unit = candidates[candidate]?.unit;
			const character = characters[index];
			if (!unit) return before;
			const attacker = character ? combineUnits(unit, character) : unit;
			return addAttack(before, { ...battle, attacker, attackType: type })
				.attacks;
		},
		[],
	);
	return setAttacks(battle, attacks);
}

/**
 * The characters that join the units that the player picked, in their order. One that the list attaches to nobody joins
 * just one of them: the first one that was picked keeps the best one for it, unless the player picked that character
 * too, and the next one gets the best of the others.
 */
function assignCharacters(
	candidates: (ListedUnit & ListCandidate)[],
	units: PickedUnit[],
): (BattleUnit | undefined)[] {
	// A unit that shoots and then fights is the same one both times, and so is its character.
	const ids = units.map(({ candidate, type }, index) => {
		const before = units
			.slice(0, index)
			.filter((unit) => unit.candidate === candidate && unit.type === type);
		return `${candidate} ${before.length}`;
	});
	const free = new Map(
		candidates.map(({ unit, count }, place) => {
			const own = ids.filter((_, index) => units[index]?.candidate === place);
			return [unit, count - new Set(own).size];
		}),
	);
	const joined = new Map<string, BattleUnit>();
	for (const [index, { candidate, characters }] of units.entries()) {
		const id = ids[index] ?? "";
		const best = characters
			.map((place) => candidates[candidate]?.characters[place])
			.find((character) => character && (free.get(character) ?? 0) > 0);
		if (!best || joined.has(id)) continue;
		joined.set(id, best);
		free.set(best, (free.get(best) ?? 0) - 1);
	}
	return ids.map((id) => joined.get(id));
}
