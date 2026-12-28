import { formatFixed } from "@/lib/number";
import type { SimulationResult } from "@/simulation/types";
import { getModelGroups } from "./simulation";
import type { BattlePart, BattleUnit } from "./types";

/** What a unit costs, or null if that isn't known. */
export function getPoints(unit: BattleUnit): number | null {
	return addUp(unit.parts.map((part) => getPartPoints(unit, part)));
}

/**
 * The share of a unit's points that it loses. A model with half of its wounds counts as half, with those that it
 * fought with, which its wargear, its enhancement and the rules of its army can add to.
 */
export function getPointsLost(
	unit: BattleUnit,
	{ groups }: SimulationResult,
): number | null {
	const modelGroups = getModelGroups(unit);
	return addUp(
		unit.parts.map((part) => {
			const ids = modelGroups
				.filter(({ model }) => model.partId === part.id)
				.map(({ id }) => id);
			const own = groups.filter(({ id }) => ids.includes(id));
			const wounds = own.reduce(
				(sum, { models, wounds }) => sum + models * wounds,
				0,
			);
			const lost = own.reduce((sum, { damage }) => sum + damage.mean, 0);
			const points = getPartPoints(unit, part);
			return points && (points * lost) / Math.max(1, wounds);
		}),
	);
}

/** The price of the smallest size that has room for all models, with the enhancement that the part has. */
function getPartPoints(
	{ models, enhancement }: BattleUnit,
	{ id, points = [] }: BattlePart,
): number | null {
	const size = models
		.filter(({ partId }) => partId === id)
		.reduce((sum, { count }) => sum + count, 0);
	const price = points.find((option) => option.models >= size) ?? points.at(-1);
	const extra = enhancement?.bearer === id ? enhancement.cost : 0;
	return price ? price.cost + extra : null;
}

/** Points are whole numbers. Of very many, only the size matters, such as "1.2m". */
export function formatPoints(points: number): string {
	return points < 100_000
		? formatFixed(points)
		: points.toLocaleString("en-GB", { notation: "compact" });
}

function addUp(values: (number | null)[]): number | null {
	return values.reduce(
		(sum, value) => (sum === null || value === null ? null : sum + value),
		0,
	);
}
