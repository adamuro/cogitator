import type { Unit } from "../types";
import type { Row } from "./tables";

/**
 * Reads what each size of a unit costs. Armies pay more for further copies of some units, but the first
 * price always comes first.
 */
export function importPoints(
	rows: Row<"Datasheets_models_cost">[],
): Unit["points"] {
	const points = new Map<number, number>();
	for (const { description = "", cost } of rows) {
		const models = Number(description.match(/(\d+) models?$/)?.[1]);
		if (models && !points.has(models)) points.set(models, Number(cost));
	}

	return [...points]
		.map(([models, cost]) => ({ models, cost }))
		.sort((a, b) => a.models - b.models);
}
