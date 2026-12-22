import type { BattleUnit } from "@/battle/types";
import { getWeaponCount } from "@/battle/unit";
import { getWargearCount } from "@/battle/wargear";
import type { Problem } from "./match";

/**
 * What a unit of a list attacks with, and the wargear and enhancement that it has, as in "4× Bolt Rifle, 1× Plasma
 * Pistol · Artificer Armour". Weapons with a profile for each type of attack are named once.
 */
export function describeLoadout(unit: BattleUnit): string {
	const counts = new Map<string, number>();
	const count = (name: string, value: number) => {
		if (value > 0) counts.set(name, Math.max(counts.get(name) ?? 0, value));
	};
	for (const weapon of unit.weapons) {
		count(weapon.name, getWeaponCount(unit, weapon));
	}
	for (const wargear of unit.wargear ?? []) {
		count(wargear.name, getWargearCount(unit, wargear));
	}
	const loadout = [...counts]
		.map(([name, value]) => `${value}×\u00a0${name}`)
		.join(", ");
	return [loadout, unit.enhancement?.name].filter(Boolean).join(" · ");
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
