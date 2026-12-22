import type { BattleUnit } from "@/battle/types";
import { getWeaponCount } from "@/battle/unit";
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
