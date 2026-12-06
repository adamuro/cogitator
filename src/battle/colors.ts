const COLORS = 8;

/** The weapons in the order of their colours. A colour without a weapon is free. */
export type ColorSlots = (string | null)[];

/** A weapon keeps its colour for as long as it's used. A new one gets the first colour that's free. */
export function assignColors(slots: ColorSlots, weapons: string[]): ColorSlots {
	const assigned = slots.map((id) => (id && weapons.includes(id) ? id : null));
	for (const id of weapons) {
		if (assigned.includes(id)) continue;

		const free = assigned.indexOf(null);
		assigned[free >= 0 ? free : assigned.length] = id;
	}
	return assigned;
}

/** Weapons that are left when there are no more colours share a grey one. */
export function getColor(slots: ColorSlots, weapon: string): string {
	const index = slots.indexOf(weapon);
	return index >= 0 && index < COLORS
		? `var(--weapon-${index})`
		: "var(--weapon-other)";
}
