import { DICE_NUMBER_REGEX } from "@/lib/regex";

/** A fixed number or a dice roll, such as 2, D6 or 2D3+1. */
export interface Dice {
	count: number;
	sides: number;
	bonus: number;
	/** Totals up to this one are re-rolled once. Left out if there are no re-rolls. */
	rerollUpTo?: number;
}

/** Returns a number from 0 up to, but not including, 1. */
export type Random = () => number;

export function isDice(text: string): boolean {
	return DICE_NUMBER_REGEX.test(text);
}

export function fixed(bonus: number): Dice {
	return { count: 0, sides: 0, bonus };
}

export function parseDice(text: string): Dice {
	if (!isDice(text)) throw new Error(`Invalid dice format: ${text}`);

	const [dice = "", bonus = "0"] = text.split("+");
	if (!dice.includes("D")) return fixed(Number(dice));

	const [count, sides] = dice.split("D");
	return {
		count: Number(count || 1),
		sides: Number(sides),
		bonus: Number(bonus),
	};
}

export function averageDice(dice: Dice): number {
	if (dice.rerollUpTo !== undefined) {
		let average = 0;
		for (const [total, chance] of getTotals(dice)) average += total * chance;
		return average;
	}
	return (dice.count * (dice.sides + 1)) / 2 + dice.bonus;
}

/** The chance of each total of a roll, by the total. */
export function getTotals({
	count,
	sides,
	bonus,
	rerollUpTo,
}: Dice): Map<number, number> {
	if (rerollUpTo !== undefined) {
		const first = getTotals({ count, sides, bonus });
		const again = [...first]
			.filter(([total]) => total <= rerollUpTo)
			.reduce((sum, [, chance]) => sum + chance, 0);
		return new Map(
			[...first].map(([total, chance]) => [
				total,
				chance * ((total > rerollUpTo ? 1 : 0) + again),
			]),
		);
	}
	let totals = new Map([[bonus, 1]]);
	for (let i = 0; i < count; i++) {
		const next = new Map<number, number>();
		for (const [total, chance] of totals) {
			for (let face = 1; face <= sides; face++) {
				next.set(total + face, (next.get(total + face) ?? 0) + chance / sides);
			}
		}
		totals = next;
	}
	return totals;
}

/** What a die with this many sides shows when a D6 has this value. A D3 is a D6 halved, rounding up. */
export function readD6(value: number, sides: number): number {
	return sides === 3 ? Math.ceil(value / 2) : Math.min(value, sides);
}

export function rollDie(sides: number, random: Random): number {
	return Math.floor(random() * sides) + 1;
}

export function rollDice(dice: Dice, random: Random): number {
	const total = rollOnce(dice, random);
	return dice.rerollUpTo !== undefined && total <= dice.rerollUpTo
		? rollOnce(dice, random)
		: total;
}

function rollOnce({ count, sides, bonus }: Dice, random: Random): number {
	let total = bonus;
	for (let i = 0; i < count; i++) total += rollDie(sides, random);
	return total;
}

/**
 * A seeded random number generator (mulberry32). The same fight always gives the same result, so
 * the numbers on screen only change when the fight does.
 */
export function createRandom(seed: number): Random {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
	};
}

/**
 * Returns new dice for each run of a fight, whatever the runs before needed. So fights that only differ in what happens
 * later on start the same way, and two units in a row do the same at first as the first one on its own.
 */
export function createRunDice(seed: number): () => Random {
	const seeds = createRandom(seed);
	return () => createRandom(Math.floor(seeds() * 2 ** 32));
}
