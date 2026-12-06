/** Models that share the same characteristics, in a target or in a result. */
interface Group {
	models: number;
	/** The wounds of each model. */
	wounds: number;
}

export function countModels(groups: readonly Group[]): number {
	return groups.reduce((sum, group) => sum + group.models, 0);
}

/** The wounds of all models together. */
export function countWounds(groups: readonly Group[]): number {
	return groups.reduce((sum, group) => sum + group.models * group.wounds, 0);
}
