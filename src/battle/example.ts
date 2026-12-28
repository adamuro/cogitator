import type { Unit } from "@/catalogue/types";
import { EMPTY_BATTLE } from "./sides";
import type { Battle } from "./types";
import { createUnit } from "./unit";

/** The datasheets of the example: a Hellblaster Squad, and the Khorne Berzerkers that it shoots at. */
export const EXAMPLE_IDS = { attacker: "000002098", defender: "000002627" };

/**
 * A fight that new players can look at before they pick units of their own, set up as if they had picked these two.
 * Null while the catalogue doesn't have them, such as before it has loaded.
 */
export function createExample(
	datasheets: ReadonlyMap<string, Unit>,
): Battle | null {
	const attacker = datasheets.get(EXAMPLE_IDS.attacker);
	const defender = datasheets.get(EXAMPLE_IDS.defender);
	if (!attacker || !defender) return null;
	return {
		...EMPTY_BATTLE,
		attacker: createUnit(attacker, attacker.faction),
		defender: createUnit(defender, defender.faction),
		// What Hellblasters are better at, which picking them would play out first.
		attackType: "ranged",
	};
}

/** Whether the catalogue has both units of the example. */
export function hasExample(datasheets: ReadonlyMap<string, Unit>): boolean {
	return Object.values(EXAMPLE_IDS).every((id) => datasheets.has(id));
}

/** Whether the units of the example still fight each other, however the player has changed them. */
export function isExample({ attacker, defender }: Battle): boolean {
	return (
		attacker?.parts[0]?.id === EXAMPLE_IDS.attacker &&
		defender?.parts[0]?.id === EXAMPLE_IDS.defender
	);
}
