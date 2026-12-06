import { isDice } from "@/simulation/dice";

/*
 * These functions read what players type. They return null if the text isn't valid.
 */

export function parseNumber(
	text: string,
	minimum: number,
	maximum = 999,
): number | null {
	const value = text.trim().replace(/^[-−]/, "");
	const number = Number(value);
	return /^\d{1,3}$/.test(value) && number >= minimum && number <= maximum
		? number
		: null;
}

export function parseDiceNumber(text: string): string | null {
	const value = text.trim().toUpperCase();
	return isDice(value) ? value : null;
}

/** Reads rolls such as "3+". An empty text means that there is none. */
export function parseRoll(text: string): number | undefined | null {
	const value = text.trim();
	if (["", "-", "–"].includes(value)) return undefined;

	const roll = value.match(/^([2-6])\+?$/)?.[1];
	return roll ? Number(roll) : null;
}

export function formatRoll(roll: number | undefined): string {
	return roll && roll <= 6 ? `${roll}+` : "–";
}
