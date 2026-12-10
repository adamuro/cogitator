import type { Amount } from "@/catalogue/types";
import type { BattleUnit } from "./types";

/** The datasheets refer to models by their place in the unit. */
export function getModelId(partId: string, index: number): string {
	return `${partId}-model-${index}`;
}

/** Works out numbers such as "1 for every 5 models in the unit", for a part of the unit. */
export function sumAmounts(
	unit: BattleUnit,
	partId: string,
	amounts: Amount[],
): number {
	return amounts.reduce((sum, { count, per, model }) => {
		// "For every 5 models in this unit" counts all of them, even if it's only for one kind of model.
		if (per) return sum + count * Math.floor(getPartSize(unit, partId) / per);
		if (model !== undefined) {
			const id = getModelId(partId, model);
			return (
				sum + count * (unit.models.find((other) => other.id === id)?.count ?? 0)
			);
		}
		return sum + count;
	}, 0);
}

export function getPartSize(unit: BattleUnit, partId: string): number {
	return unit.models.reduce(
		(sum, model) => (model.partId === partId ? sum + model.count : sum),
		0,
	);
}
