import { addRules, getAttackingWeapons, getFightFacts } from "./simulation";
import { addStratagem } from "./stratagems";
import type { Battle } from "./types";

const COLORS = 8;

/** The weapons or units in the order of their colours. A colour without one is free. */
export type ColorSlots = (string | null)[];

/**
 * Everything keeps its colour for as long as it's there. What's new gets the colour of what it took the place of, or
 * the first one that's free.
 */
export function assignColors(slots: ColorSlots, ids: string[]): ColorSlots {
	const isKnown = ids.some((id) => slots.includes(id));
	const assigned = isKnown
		? slots.map((id) => (id && ids.includes(id) ? id : null))
		: [];
	for (const id of ids) {
		if (assigned.includes(id)) continue;

		const replaced = assigned.findIndex(
			(other, index) => other === null && slots[index] !== null,
		);
		const free = replaced >= 0 ? replaced : assigned.indexOf(null);
		assigned[free >= 0 ? free : assigned.length] = id;
	}
	return assigned;
}

/** What's left when there are no more colours shares a grey one. */
export function getColor(slots: ColorSlots, id: string): string {
	const index = slots.indexOf(id);
	return index >= 0 && index < COLORS
		? `var(--weapon-${index})`
		: "var(--weapon-other)";
}

/**
 * The ids of the weapons that attack, and of rules like Explosives. The weapons come first, so that they have the same
 * colours without the rules that inflict mortal wounds.
 */
export function listAttacking(battle: Battle): string[] {
	const { attacker, attackType, stratagems, detachments } = battle;
	if (!attacker) return [];
	const unit = addStratagem(
		addRules(attacker, detachments.attacker),
		stratagems.attacker,
		"attacker",
		attackType,
	);
	const weapons = getAttackingWeapons(unit, attackType, getFightFacts(battle));
	return [
		...weapons.filter(({ mortalWounds }) => !mortalWounds),
		...weapons.filter(({ mortalWounds }) => mortalWounds),
	].map(({ id }) => id);
}
