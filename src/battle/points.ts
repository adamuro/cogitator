import type { SimulationResult } from "@/simulation/types";
import { getModelGroups } from "./simulation";
import type { BattlePart, BattleUnit } from "./types";

/** What a unit costs, or null if that isn't known. */
export function getPoints(unit: BattleUnit): number | null {
	return addUp(unit.parts.map((part) => getPartPoints(unit, part)));
}

/**
 * The share of a unit's points that it loses. A model with half of its wounds counts as half, those that
 * its wargear adds included.
 */
export function getPointsLost(
	unit: BattleUnit,
	{ groups }: SimulationResult,
): number | null {
	const modelGroups = getModelGroups(unit);
	return addUp(
		unit.parts.map((part) => {
			const own = modelGroups.filter(({ model }) => model.partId === part.id);
			const wounds = own.reduce(
				(sum, { count, wounds }) => sum + count * wounds,
				0,
			);
			const lost = groups
				.filter(({ id }) => own.some((group) => group.id === id))
				.reduce((sum, { damage }) => sum + damage.mean, 0);
			const points = getPartPoints(unit, part);
			return points && (points * lost) / Math.max(1, wounds);
		}),
	);
}

/** The price of the smallest size that has room for all models. */
function getPartPoints(
	{ models }: BattleUnit,
	{ id, points = [] }: BattlePart,
): number | null {
	const size = models
		.filter(({ partId }) => partId === id)
		.reduce((sum, { count }) => sum + count, 0);
	const price = points.find((option) => option.models >= size) ?? points.at(-1);
	return price?.cost ?? null;
}

function addUp(values: (number | null)[]): number | null {
	return values.reduce(
		(sum, value) => (sum === null || value === null ? null : sum + value),
		0,
	);
}
