import { Tally } from "./tally";
import type { Distribution } from "./types";
import type { DefendingUnit } from "./unit";

/** What has happened to the target after each of several activations in a row. Each list starts with the first. */
export interface Progress {
	/** The chance that the unit is destroyed by then. */
	destroyed: number[];
	/** The models slain since the first activation. */
	slain: Distribution[];
	/** The wounds lost since the first activation. */
	damage: Distribution[];
}

/** Counts what has happened after each activation, each time that they're all played out. */
export class ProgressRecorder {
	private readonly destroyed: number[];
	private readonly slain: Tally[];
	private readonly damage: Tally[];

	constructor(activations: number) {
		this.destroyed = Array.from({ length: activations }, () => 0);
		this.slain = Array.from({ length: activations }, () => new Tally());
		this.damage = Array.from({ length: activations }, () => new Tally());
	}

	/** @param index The activation that's just over. */
	public add(index: number, unit: DefendingUnit): void {
		this.slain[index]?.add(unit.modelsLost);
		this.damage[index]?.add(unit.woundsLost);
		if (unit.isDestroyed) {
			this.destroyed[index] = (this.destroyed[index] ?? 0) + 1;
		}
	}

	/** @param runs How often the activations were played out. */
	public getProgress(runs: number): Progress {
		return {
			destroyed: this.destroyed.map((count) => count / runs),
			slain: this.slain.map((tally) => tally.getDistribution()),
			damage: this.damage.map((tally) => tally.getDistribution()),
		};
	}
}
