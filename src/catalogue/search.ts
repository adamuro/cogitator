import type { Unit } from "./types";

export interface UnitGroup {
	title: string;
	units: Unit[];
}

/** The groups of an army and the keywords of their units. The first one that fits counts. */
const ROLES: [title: string, keywords: string[]][] = [
	["Characters", ["CHARACTER"]],
	["Battleline", ["BATTLELINE"]],
	["Infantry", ["INFANTRY"]],
	["Mounted", ["MOUNTED"]],
	["Beasts", ["BEAST", "BEASTS", "SWARM"]],
	["Monsters", ["MONSTER"]],
	["Vehicles", ["VEHICLE"]],
	["Fortifications", ["FORTIFICATION"]],
];

/** Returns every army and its number of units, without allies. */
export function getArmies(units: Unit[]): Map<string, number> {
	const armies = new Map<string, number>();
	for (const name of units.flatMap((unit) => unit.armies).sort()) {
		armies.set(name, (armies.get(name) ?? 0) + 1);
	}
	return armies;
}

/** Returns every unit that an army can take, grouped by what they are. */
export function getArmyUnits(units: Unit[], army: string): UnitGroup[] {
	const own = units.filter(({ armies }) => armies.includes(army));
	const getRole = ({ keywords }: Unit) =>
		ROLES.find(([, known]) => known.some((role) => keywords.includes(role)));

	return [
		...ROLES.map((role) => ({
			title: role[0],
			units: own.filter((unit) => getRole(unit) === role),
		})),
		{ title: "Other units", units: own.filter((unit) => !getRole(unit)) },
		{ title: "Allies", units: units.filter((unit) => isAlly(unit, army)) },
	].filter((group) => group.units.length > 0);
}

/** Finds units by their name or army. Those of the chosen army come first. */
export function searchUnits(
	units: Unit[],
	query: string,
	army?: string,
): UnitGroup[] {
	const matches = findUnits(units, query);
	const isOwn = (unit: Unit) => army !== undefined && canTake(army, unit);

	return [
		{ title: army ?? "", units: matches.filter(isOwn) },
		{
			title: army ? "Other armies" : "All armies",
			units: matches.filter((unit) => !isOwn(unit)),
		},
	].filter((group) => group.units.length > 0);
}

/** Whether a unit can be part of an army, also as an ally. */
export function canTake(army: string, unit: Unit): boolean {
	return unit.armies.includes(army) || isAlly(unit, army);
}

function isAlly({ allyOf = [] }: Unit, army: string): boolean {
	return allyOf.includes(army);
}

/** Whether a name has every word of the query. */
export function matchesName(name: string, query: string): boolean {
	const text = simplify(name);
	return simplify(query)
		.split(" ")
		.every((word) => text.includes(word));
}

/** Returns the units that match every word of the query, best matches first. */
function findUnits(units: Unit[], query: string): Unit[] {
	const text = simplify(query);
	const words = text.split(" ").filter(Boolean);

	return units
		.map((unit) => {
			const name = simplify(unit.name);
			const fullText = [name, ...unit.armies.map(simplify)].join(" ");
			return {
				unit,
				isMatch: words.every((word) => fullText.includes(word)),
				score: (name === text ? 2 : 0) + (name.startsWith(text) ? 1 : 0),
			};
		})
		.filter(({ isMatch }) => isMatch)
		.sort((a, b) => b.score - a.score || a.unit.name.localeCompare(b.unit.name))
		.map(({ unit }) => unit);
}

/** Makes sure that "tau" finds the "T'au Empire" and "shield captain" a "Shield-Captain". */
function simplify(text: string): string {
	return text
		.toLowerCase()
		.normalize("NFD")
		.replaceAll("-", " ")
		.replace(/[^a-z0-9 ]/g, "")
		.trim();
}
