import type { BestUnit, Target } from "../types";

export function createTarget(target: Partial<Target> = {}): Target {
	return {
		id: "trolls",
		name: "Trolls",
		phrase: "Trolls",
		army: "Trolls",
		points: 100,
		models: [{ name: "Troll", count: 5, toughness: 6, wounds: 2, save: 4 }],
		updated: "2026-01-05",
		armies: [{ name: "Elves" }, { name: "Trolls" }],
		units: [],
		...target,
	};
}

export function createBestUnit(unit: Partial<BestUnit> = {}): BestUnit {
	return {
		army: "Elves",
		type: "ranged",
		names: ["Archers"],
		weapons: [{ name: "Bow", count: 5 }],
		points: 80,
		needed: 160,
		fight: { v: 1, u: [["archers"], ["trolls"]], g: [null, null] },
		...unit,
	};
}
