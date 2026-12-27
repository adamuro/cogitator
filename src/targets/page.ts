import type { AttackType } from "@/simulation/types";
import type { BestUnit, Target } from "./types";

/** The page that lists all targets, which those of the targets are below. */
export const TARGETS_PATH = "/best-units-against";

/** How many of the best units of all armies there are above those of each army. */
const BEST_OF_ALL = 6;

/** The address of the page of a target, which ends with its slug. */
export function getTargetPath(slug: string): string {
	return `${TARGETS_PATH}/${slug}`;
}

/** Where the page with all targets has those of an army, such as "tau-empire". */
export function getArmyId(army: string): string {
	return army
		.toLowerCase()
		.replaceAll("'", "")
		.replace(/[^a-z]+/g, "-");
}

/** The targets of each army, with the armies and the targets in the order of their names. */
export function groupTargets(
	targets: ReadonlyMap<string, Target>,
): { army: string; targets: [slug: string, target: Target][] }[] {
	const armies = [...new Set([...targets.values()].map(({ army }) => army))];
	return armies.sort().map((army) => ({
		army,
		targets: [...targets]
			.filter(([, target]) => target.army === army)
			.sort(([, a], [, b]) => a.name.localeCompare(b.name)),
	}));
}

/** The units of an army for a type of attack, the best first. */
export function getUnitsOf(
	{ units }: Target,
	army: string,
	type: AttackType,
): BestUnit[] {
	return units.filter((unit) => unit.army === army && unit.type === type);
}

/**
 * The best units of all armies for a type of attack. Those with the same name, such as the Defilers of five armies, are
 * only there once, as the best one of them.
 */
export function getBestOfAll({ units }: Target, type: AttackType): BestUnit[] {
	const names = new Set<string | undefined>();
	return units
		.filter((unit) => unit.type === type)
		.sort((a, b) => a.needed - b.needed)
		.filter(({ names: [name] }) => {
			const isNew = !names.has(name);
			names.add(name);
			return isNew;
		})
		.slice(0, BEST_OF_ALL);
}

/** What search engines show about the page of a target, in the words that people search for. */
export function describePage(target: Target): string {
	const list = (type: AttackType) =>
		getBestOfAll(target, type)
			.slice(0, 3)
			.map(({ names }) => names.join(" + "))
			.join(", ");
	return `How to kill ${target.phrase}: the units of every army that do it with the fewest points. The best at shooting: ${list("ranged")}. At fighting: ${list("melee")}.`;
}
