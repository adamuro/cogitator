import type { Unit } from "../types";

/**
 * Factions that can field allies have their own copies of them, like the Skitarii of Imperial Knights.
 * This only keeps the originals, which can lead the same units as their copies.
 */
export function mergeCopies(units: Unit[]): Unit[] {
	const originals = new Map<string, Unit>();
	const originalIds = new Map<string, string>();

	// The originals are older, so they have lower ids.
	for (const unit of [...units].sort((a, b) => a.id.localeCompare(b.id))) {
		// Names can be written differently, such as "Death Korps Of Krieg".
		const key = `${unit.faction}: ${unit.name}`.toLowerCase();
		const original = originals.get(key);
		originals.set(
			key,
			original
				? {
						...original,
						allyOf: [...(original.allyOf ?? []), ...(unit.allyOf ?? [])],
						leads: [...original.leads, ...unit.leads],
						// The copies can also be targeted with the stratagems of the armies that take them as allies.
						stratagems: [
							...new Set([...original.stratagems, ...unit.stratagems]),
						],
					}
				: unit,
		);
		originalIds.set(unit.id, original?.id ?? unit.id);
	}

	return [...originals.values()].map((unit) => ({
		...unit,
		leads: [...new Set(unit.leads.flatMap((id) => originalIds.get(id) ?? []))],
	}));
}
