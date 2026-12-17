import {
	formatChance,
	formatCount,
	formatNumber,
	getChanceOfAtLeast,
	getPercentile,
	type Outcome,
} from "@/battle/outcome";
import { getPointsLost } from "@/battle/points";
import type { BattleUnit } from "@/battle/types";
import type { SimulationResult } from "@/simulation/types";
import { Card } from "./card";

interface StatisticsProps {
	defender: BattleUnit;
	result: SimulationResult;
	outcome: Outcome;
	/** What all attackers cost, or null if that isn't known. */
	cost: number | null;
	/** The wounds that they lose to what they attack with, by its name. */
	ownLosses: ReadonlyMap<string, number>;
	/** How many activations like this one it takes to destroy the unit. Missing if several units attack it. */
	activations?: number;
}

export function Statistics({
	defender,
	result,
	outcome,
	cost,
	ownLosses,
	activations,
}: StatisticsProps) {
	const { chances, total } = outcome;
	const wasted = result.weapons.reduce(
		(sum, weapon) => sum + weapon.wasted.mean,
		0,
	);
	const [worst, best] = [0.1, 0.9].map((share) =>
		getPercentile(chances, share),
	);
	const pointsLost = getPointsLost(defender, result);

	const statistics: [label: string, value: string][] = [
		["Worst 10%", worst ? `≤ ${worst}` : "0"],
		["Best 10%", best === total ? `${best}` : `≥ ${best}`],
		["No damage", formatChance(result.damage.chances[0] ?? 0)],
		[
			"Half or more",
			formatChance(getChanceOfAtLeast(chances, Math.ceil(total / 2))),
		],
		["Wasted damage", formatNumber(wasted)],
	];
	if (activations !== undefined) {
		statistics.push([
			"Activations needed",
			Number.isFinite(activations) ? formatNumber(activations) : "–",
		]);
	}
	if (cost && pointsLost !== null) {
		statistics.push(["Points return", formatChance(pointsLost / cost)]);
	}
	for (const [name, wounds] of ownLosses) {
		statistics.push([
			`Lost to ${name}`,
			formatCount(formatNumber(wounds), "wound"),
		]);
	}

	return (
		<Card title="Statistics" wide>
			<dl className="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-x-8">
				{statistics.map(([label, value]) => (
					<div
						key={label}
						className="flex justify-between gap-4 border-t py-1.5"
					>
						<dt className="text-muted-foreground">{label}</dt>
						<dd className="text-right font-medium">{value}</dd>
					</div>
				))}
			</dl>
		</Card>
	);
}
