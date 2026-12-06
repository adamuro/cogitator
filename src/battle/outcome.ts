import { countModels, countWounds } from "@/simulation/groups";
import type { Distribution, SimulationResult } from "@/simulation/types";

export interface Outcome extends Distribution {
	noun: "model" | "wound";
	verb: "slain" | "lost";
	/** The best possible result. */
	total: number;
}

/** Returns how the result can be measured. The first way is the most useful one. */
export function getOutcomes({
	groups,
	slain,
	damage,
}: SimulationResult): Outcome[] {
	const models: Outcome = {
		...slain,
		noun: "model",
		verb: "slain",
		total: countModels(groups),
	};
	const wounds: Outcome = {
		...damage,
		noun: "wound",
		verb: "lost",
		total: countWounds(groups),
	};

	if (models.total === 1) return [wounds];
	if (models.total === wounds.total) return [models];
	return slain.mean >= 0.5 ? [models, wounds] : [wounds, models];
}

/** The results that a quarter, half and three quarters of all fights stay at or below. */
export function getQuartiles(chances: number[]): [number, number, number] {
	return [
		getPercentile(chances, 0.25),
		getPercentile(chances, 0.5),
		getPercentile(chances, 0.75),
	];
}

/** The result that a share of all fights stays at or below. */
export function getPercentile(chances: number[], share: number): number {
	let total = 0;
	for (const [result, chance] of chances.entries()) {
		total += chance;
		if (total >= share) return result;
	}
	return chances.length - 1;
}

export function getMostLikely(chances: number[]): number {
	return chances.indexOf(Math.max(...chances));
}

export function getChanceOfAtLeast(chances: number[], minimum: number): number {
	return chances.slice(minimum).reduce((sum, chance) => sum + chance, 0);
}

export function formatNumber(value: number): string {
	const digits = value < 99.95 ? 1 : 0;
	return value.toLocaleString("en-GB", {
		minimumFractionDigits: digits,
		maximumFractionDigits: digits,
	});
}

/** Chances below this are shown as "<1%". Results this unlikely are left out where they'd only take room. */
export const NEGLIGIBLE_CHANCE = 0.005;

export function formatChance(chance: number): string {
	if (chance > 0 && chance < NEGLIGIBLE_CHANCE) return "<1%";
	if (chance < 1 && chance > 1 - NEGLIGIBLE_CHANCE) return ">99%";
	return `${Math.round(chance * 100)}%`;
}

/** Returns texts such as "3–5", or "3" if both ends are the same. */
export function formatRange(low: number, high: number): string {
	return low === high ? `${low}` : `${low}–${high}`;
}

/** Returns texts such as "1 model" and "3 models". */
export function formatCount(count: number | string, noun: string): string {
	const text =
		typeof count === "number" ? count.toLocaleString("en-GB") : count;
	return `${text} ${noun}${text === "1" ? "" : "s"}`;
}

/** Returns what a result counts, such as "models slain" or "hits". */
export function formatMeasure(noun: string, verb = ""): string {
	return `${noun}s ${verb}`.trim();
}

/** Returns a result, such as "3 models slain" or "1 hit". */
export function formatResult(
	count: number | string,
	noun: string,
	verb = "",
): string {
	return `${formatCount(count, noun)} ${verb}`.trim();
}
