import { formatCount } from "@/battle/outcome";
import type { BattleUnit } from "@/battle/types";
import { getUnitName, getWeaponCount } from "@/battle/unit";
import { getWargearCount } from "@/battle/wargear";
import type { Problem } from "./match";

export interface LoadoutItem {
	name: string;
	count: number;
}

/** What a unit of a list attacks with, by the type of attack, and the wargear and enhancement that it has. */
export interface Loadout {
	ranged: LoadoutItem[];
	melee: LoadoutItem[];
	/** Those that aren't weapons too, as a gun drone is. */
	wargear: LoadoutItem[];
	enhancement?: string;
}

/**
 * What a unit of a list attacks with, and the wargear and enhancement that it has. Weapons with a profile for each
 * type of attack are in both, and those that the characters attached to a unit have too are added up.
 */
export function getLoadout(unit: BattleUnit): Loadout {
	const ranged = new Map<string, number>();
	const melee = new Map<string, number>();
	for (const weapon of unit.weapons) {
		const counts = weapon.type === "melee" ? melee : ranged;
		add(counts, weapon.name, getWeaponCount(unit, weapon));
	}
	const wargear = new Map<string, number>();
	for (const piece of unit.wargear ?? []) {
		if (ranged.has(piece.name) || melee.has(piece.name)) continue;
		add(wargear, piece.name, getWargearCount(unit, piece));
	}
	return {
		ranged: toItems(ranged),
		melee: toItems(melee),
		wargear: toItems(wargear),
		enhancement: unit.enhancement?.name,
	};
}

function add(counts: Map<string, number>, name: string, count: number) {
	if (count > 0) counts.set(name, (counts.get(name) ?? 0) + count);
}

function toItems(counts: Map<string, number>): LoadoutItem[] {
	return [...counts].map(([name, count]) => ({ name, count }));
}

/** This many names are enough to tell units apart. */
const MAX_DIFFERENCES = 2;

/**
 * What tells each unit of a list apart from others with the same name: how many models it has, as in "10 models", or
 * else what it has more of than they do, as in "Plasma pistol". Empty if the name is enough, or if it only has less.
 */
export function describeDifferences(units: BattleUnit[]): string[] {
	const sizes = units.map(({ models }) =>
		models.reduce((sum, { count }) => sum + count, 0),
	);
	return units.map((unit, index) => {
		const size = sizes[index] ?? 0;
		const same = units.filter(
			(other) => other !== unit && getUnitName(other) === getUnitName(unit),
		);
		if (same.length === 0) return "";
		const alike = same.filter((other) => sizes[units.indexOf(other)] === size);
		if (alike.length === 0) return formatCount(size, "model");

		const others = alike.map(countItems);
		const more = [...countItems(unit)].map(([name, count]) => ({
			name,
			// How many of the others have fewer.
			fewer: others.filter((items) => (items.get(name) ?? 0) < count).length,
		}));
		const unique = more.filter(({ fewer }) => fewer === others.length);
		return (
			unique.length > 0
				? unique.slice(0, 1)
				: more.filter(({ fewer }) => fewer > 0).slice(0, MAX_DIFFERENCES)
		)
			.map(({ name }) => name)
			.join(", ");
	});
}

/** Everything that a unit has, by name. */
function countItems(unit: BattleUnit): Map<string, number> {
	const { ranged, melee, wargear, enhancement } = getLoadout(unit);
	return new Map([
		...[...ranged, ...melee, ...wargear].map(
			({ name, count }): [string, number] => [name, count],
		),
		...(enhancement ? [[enhancement, 1] as [string, number]] : []),
	]);
}

/**
 * What a list has for a unit that it couldn't be set up with, as in "Not found: Bolt Carbine · Plasma Pistol: 5 of 7".
 * Empty if there's nothing.
 */
export function describeProblems(problems: Problem[]): string {
	const unknown = problems.flatMap((problem) =>
		problem.type === "unknown" ? [problem.name] : [],
	);
	const counts = problems.flatMap((problem) => {
		if (problem.type === "models") {
			return [`${problem.count} of ${problem.wanted} models`];
		}
		return problem.type === "count"
			? [`${problem.name}: ${problem.count} of ${problem.wanted}`]
			: [];
	});
	return [
		...(unknown.length > 0
			? [`Not found: ${[...new Set(unknown)].join(", ")}`]
			: []),
		...counts,
	].join(" · ");
}
