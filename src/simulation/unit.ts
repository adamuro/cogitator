import type { TargetGroup } from "./types";

interface GroupState {
	group: TargetGroup;
	models: number;
	/** Wounds left on the model that takes damage next. */
	wounds: number;
	woundsLost: number;
}

/** Keeps track of the target unit while it's being attacked. */
export class DefendingUnit {
	private readonly groups: GroupState[];
	public modelsLeft = 0;
	public modelsLost = 0;
	public woundsLost = 0;

	constructor(groups: TargetGroup[]) {
		this.groups = groups.map((group) => ({
			group,
			models: group.models,
			wounds: group.wounds,
			woundsLost: 0,
		}));
		for (const { models } of groups) this.modelsLeft += models;
	}

	public get isDestroyed(): boolean {
		return this.modelsLeft === 0;
	}

	/** How many models of a group are left. */
	public getModelsLeft(index: number): number {
		return this.groups[index]?.models ?? 0;
	}

	/** The wounds left on the model of a group that takes damage next. */
	public getWoundsLeft(index: number): number {
		return this.groups[index]?.wounds ?? 0;
	}

	/** The Wounds characteristic of a group's models. */
	public getWounds(index: number): number {
		return this.groups[index]?.group.wounds ?? 0;
	}

	public getLosses(index: number) {
		const state = this.groups[index];
		return {
			models: state ? state.group.models - state.models : 0,
			wounds: state?.woundsLost ?? 0,
		};
	}

	/**
	 * The group whose Toughness is used against the whole unit. Leaders don't count while there are
	 * other models left. Returns -1 if the unit is destroyed.
	 */
	public getToughestGroup(): number {
		return this.findGroup(
			({ group }) => group.toughness - (group.attached ? 100 : 0),
		);
	}

	/** The character picked out by a weapon with Precision. Returns -1 if there isn't one. */
	public getCharacter(): number {
		return this.groups.findIndex(
			({ group, models }) => group.character && models > 0,
		);
	}

	/**
	 * The group that takes the next attack. Wounded models come first, characters last, unless one of
	 * them has been picked out. Returns -1 if the unit is destroyed.
	 */
	public getNextGroup(pickedOut: number): number {
		if (this.groups[pickedOut]?.models) return pickedOut;

		return this.findGroup(
			({ group, wounds }) =>
				(group.character ? 0 : 2) + (wounds < group.wounds ? 1 : 0),
		);
	}

	/** Damages one model and returns the wounds it lost. Any damage beyond that is wasted. */
	public damage(index: number, amount: number): number {
		const state = this.groups[index];
		if (!state?.models) return 0;

		const lost = Math.min(amount, state.wounds);
		this.woundsLost += lost;
		state.woundsLost += lost;
		state.wounds -= lost;
		if (state.wounds === 0) {
			this.modelsLeft--;
			this.modelsLost++;
			state.models--;
			state.wounds = state.group.wounds;
		}
		return lost;
	}

	/** Returns the first group with the highest priority that still has models. */
	private findGroup(getPriority: (state: GroupState) => number): number {
		let best = -1;
		let highest = Number.NEGATIVE_INFINITY;
		for (let index = 0; index < this.groups.length; index++) {
			const state = this.groups[index];
			if (!state?.models) continue;

			const priority = getPriority(state);
			if (priority <= highest) continue;

			best = index;
			highest = priority;
		}
		return best;
	}
}
