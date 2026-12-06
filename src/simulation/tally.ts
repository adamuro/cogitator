import type { Distribution } from "./types";

/** Counts how often each result came up. */
export class Tally {
	private readonly counts: number[] = [];
	private runs = 0;

	public add(value: number) {
		this.counts[value] = (this.counts[value] ?? 0) + 1;
		this.runs++;
	}

	public getDistribution(): Distribution {
		const chances = Array.from(
			this.counts,
			(count = 0) => count / Math.max(1, this.runs),
		);
		const mean = chances.reduce(
			(sum, chance, value) => sum + chance * value,
			0,
		);
		const variance = chances.reduce(
			(sum, chance, value) => sum + chance * (value - mean) ** 2,
			0,
		);
		return { mean, deviation: Math.sqrt(variance), chances };
	}
}
