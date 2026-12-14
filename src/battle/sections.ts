import type { BattleUnit, Side } from "./types";

/** The sections of a unit's panel, each of which the player can open or close. */
export type SectionId =
	| "detachment"
	| "models"
	| "weapons"
	| "wargear"
	| "abilities"
	| "rules"
	| "modifiers"
	| "situation";

/** The sections that the player opened or closed, where that isn't how they start. */
export type Sections = Partial<Record<SectionId, boolean>>;

/** Both panels as they start with new units. */
export const FIRST_SECTIONS: Record<Side, Sections> = {
	attacker: {},
	defender: {},
};

/**
 * Whether a section is open. Until the player changes that, only what they choose first for a unit is: its detachment
 * and its models, and the weapons of a custom unit, which has none of a datasheet.
 */
export function isSectionOpen(
	sections: Sections,
	id: SectionId,
	{ parts }: BattleUnit,
): boolean {
	return (
		sections[id] ??
		(id === "detachment" ||
			id === "models" ||
			(id === "weapons" && parts[0]?.custom === true))
	);
}
