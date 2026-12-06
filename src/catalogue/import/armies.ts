import type { Unit } from "../types";

/**
 * Works out which armies a unit belongs to.
 *
 * @param faction The book that the unit is from, such as "Blood Angels"
 * @param list The army whose list it's on, such as "Space Marines"
 * @param factions The names of all armies that have a list
 */
export function getArmies(
	faction: string,
	list: string,
	factions: string[],
): Pick<Unit, "armies" | "allyOf"> {
	if (faction === list) return { armies: [list] };

	// Some lists include the units of another army as allies.
	if (factions.includes(faction)) return { armies: [faction], allyOf: [list] };

	// Chapters of Space Marines have their own books, but no lists.
	return { armies: [list, faction] };
}

/**
 * Chapters can also use the units of other Space Marines, unless those belong to another chapter or
 * have been replaced by a version of their own.
 *
 * @param getKeywords Returns the faction keywords of a unit, such as "Adeptus Astartes"
 */
export function shareWithChapters(
	units: Unit[],
	getKeywords: (unit: Unit) => string[],
): Unit[] {
	const chapters = new Map<string, Unit[]>();
	for (const unit of units.filter(({ armies }) => armies.length > 1)) {
		chapters.set(unit.faction, [...(chapters.get(unit.faction) ?? []), unit]);
	}

	return units.map((unit) => {
		const keywords = getKeywords(unit);
		const shared = [...chapters].filter(
			([, own]) =>
				own.some(({ armies }) => armies[0] === unit.faction) &&
				own.every(({ name }) => name !== unit.name) &&
				keywords.every((keyword) =>
					own.some((other) => getKeywords(other).includes(keyword)),
				),
		);
		return {
			...unit,
			armies: [...unit.armies, ...shared.map(([chapter]) => chapter)],
		};
	});
}
