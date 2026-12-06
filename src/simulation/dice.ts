import { DICE_NUMBER_REGEX } from "@/lib/regex";

/** A fixed number or a dice roll, such as 2, D6 or 2D3+1. */
export interface Dice {
	count: number;
	sides: number;
	bonus: number;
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
	return (dice.count * (dice.sides + 1)) / 2 + dice.bonus;
}

export function rollDie(sides: number, random: Random): number {
	return Math.floor(random() * sides) + 1;
}

export function rollDice(dice: Dice, random: Random): number {
	let total = dice.bonus;
	for (let i = 0; i < dice.count; i++) total += rollDie(dice.sides, random);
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
