import type { AttackResult } from "./attack";
import { Tally } from "./tally";
import type { SimulationResult, TargetGroup } from "./types";
import type { DefendingUnit } from "./unit";

/** The steps that are counted for each part of an attack, apart from the slain models. */
const PART_STEPS = [
	"attacks",
	"hits",
	"wounds",
	"unsaved",
	"damage",
	"wasted",
] as const;

/** What one part of the attack did in the run that's played out. */
interface Sum extends AttackResult {
	slain: number;
	started: boolean;
}

/**
 * Counts what an attack does each time that it's played out: all of it together, and each of its parts, which are the
 * weapons of a unit or the units of a bigger attack.
 */
export class Recorder {
	private readonly parts;
	private readonly groups;
	/** What all parts together did in each step before the damage. */
	private readonly totals = {
		attacks: new Tally(),
		hits: new Tally(),
		wounds: new Tally(),
		unsaved: new Tally(),
	};
	private readonly slain = new Tally();
	private readonly damage = new Tally();
	private runs = 0;
	private destroyed = 0;
	private sums: Sum[];
	/** The models that the target has lost so far in this run. */
	private modelsLost = 0;
	private wasDestroyed = false;

	/** @param ids Those of the parts, in the order in which they're summarised. */
	constructor(ids: readonly string[], groups: readonly TargetGroup[]) {
		this.parts = ids.map((id) => ({
			id,
			attacks: new Tally(),
			hits: new Tally(),
			wounds: new Tally(),
			unsaved: new Tally(),
			damage: new Tally(),
			wasted: new Tally(),
			slain: new Tally(),
			idle: 0,
		}));
		this.groups = groups.map((group) => ({
			group,
			slain: new Tally(),
			damage: new Tally(),
		}));
		this.sums = this.createSums();
	}

	/**
	 * Counts the attacks of one weapon, right after they're made.
	 * @param place Where the part that they belong to is among the ids.
	 */
	public add(place: number, result: AttackResult, unit: DefendingUnit): void {
		const part = this.parts[place];
		const sum = this.sums[place];
		if (!part || !sum) return;

		// A part is idle if the target was destroyed before its first attacks.
		if (!sum.started && this.wasDestroyed) part.idle++;
		sum.started = true;
		for (const step of PART_STEPS) sum[step] += result[step];
		sum.slain += unit.modelsLost - this.modelsLost;
		this.modelsLost = unit.modelsLost;
		this.wasDestroyed = unit.isDestroyed;
	}

	/** Ends a run, with what's left of the target. Parts that didn't attack at all were idle. */
	public finish(unit: DefendingUnit): void {
		const total = { attacks: 0, hits: 0, wounds: 0, unsaved: 0 };
		for (const [place, part] of this.parts.entries()) {
			const sum = this.sums[place];
			if (!sum) continue;
			if (!sum.started) part.idle++;
			for (const step of PART_STEPS) part[step].add(sum[step]);
			part.slain.add(sum.slain);
			total.attacks += sum.attacks;
			total.hits += sum.hits;
			total.wounds += sum.wounds;
			total.unsaved += sum.unsaved;
		}
		this.totals.attacks.add(total.attacks);
		this.totals.hits.add(total.hits);
		this.totals.wounds.add(total.wounds);
		this.totals.unsaved.add(total.unsaved);

		for (const [index, result] of this.groups.entries()) {
			const lost = unit.getLosses(index);
			result.slain.add(lost.models);
			result.damage.add(lost.wounds);
		}
		this.slain.add(unit.modelsLost);
		this.damage.add(unit.woundsLost);
		if (unit.isDestroyed) this.destroyed++;

		this.runs++;
		this.sums = this.createSums();
		this.modelsLost = 0;
		this.wasDestroyed = false;
	}

	/** Summarises every run so far. */
	public getResult(): SimulationResult {
		const { runs } = this;
		return {
			runs,
			attacks: this.totals.attacks.getDistribution(),
			hits: this.totals.hits.getDistribution(),
			wounds: this.totals.wounds.getDistribution(),
			unsaved: this.totals.unsaved.getDistribution(),
			slain: this.slain.getDistribution(),
			damage: this.damage.getDistribution(),
			destroyed: this.destroyed / runs,
			weapons: this.parts.map((part) => ({
				id: part.id,
				attacks: part.attacks.getDistribution(),
				hits: part.hits.getDistribution(),
				wounds: part.wounds.getDistribution(),
				unsaved: part.unsaved.getDistribution(),
				damage: part.damage.getDistribution(),
				wasted: part.wasted.getDistribution(),
				slain: part.slain.getDistribution(),
				idle: part.idle / runs,
			})),
			groups: this.groups.map(({ group, slain, damage }) => ({
				id: group.id,
				models: group.models,
				wounds: group.wounds,
				slain: slain.getDistribution(),
				damage: damage.getDistribution(),
			})),
		};
	}

	private createSums(): Sum[] {
		return this.parts.map(() => ({
			attacks: 0,
			hits: 0,
			wounds: 0,
			unsaved: 0,
			damage: 0,
			wasted: 0,
			slain: 0,
			started: false,
		}));
	}
}
