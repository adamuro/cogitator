import type { Unit } from "@/catalogue/types";
import { EMPTY_BATTLE, setUnit } from "./sides";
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
	const attacking = createUnit(attacker, attacker.faction);
	const defending = createUnit(defender, defender.faction);
	return setUnit(
		setUnit(EMPTY_BATTLE, "attacker", attacking),
		"defender",
		defending,
	);
}

/** Whether the units of the example still fight each other, however the player has changed them. */
export function isExample({ attacker, defender }: Battle): boolean {
	return (
		attacker?.parts[0]?.id === EXAMPLE_IDS.attacker &&
		defender?.parts[0]?.id === EXAMPLE_IDS.defender
	);
}
