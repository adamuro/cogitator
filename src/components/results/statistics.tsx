import { getBackfires } from "@/battle/mortal-wounds";
import {
	formatChance,
	formatCount,
	formatNumber,
	getChanceOfAtLeast,
	getPercentile,
	type Outcome,
} from "@/battle/outcome";
import { getPoints, getPointsLost } from "@/battle/points";
import { getHazardDamage } from "@/battle/simulation";
import type { BattleAnalysis } from "@/hooks/analysis";
import { getActivationsNeeded } from "@/simulation/repeats";
import { Card } from "./card";

interface StatisticsProps {
	analysis: BattleAnalysis;
	outcome: Outcome;
}

export function Statistics({ analysis, outcome }: StatisticsProps) {
	const { battle, fight, result } = analysis;
	const { attacker, defender } = battle;
	const { chances, total } = outcome;
	if (!attacker || !defender) return null;

	const wasted = result.weapons.reduce(
		(sum, weapon) => sum + weapon.wasted.mean,
		0,
	);
	const [worst, best] = [0.1, 0.9].map((share) =>
		getPercentile(chances, share),
	);
	const cost = getPoints(attacker);
	const pointsLost = getPointsLost(defender, result);
	const activations = getActivationsNeeded(fight, result);
	const { weapons } = fight.attack;
	const ownLosses: [name: string, wounds: number][] = [
		["Hazardous", getHazardDamage(attacker, weapons)],
		...getBackfires(weapons),
	];

	const statistics: [label: string, value: string][] = [
		["Worst 10%", worst ? `≤ ${worst}` : "0"],
		["Best 10%", best === total ? `${best}` : `≥ ${best}`],
		["No damage", formatChance(result.damage.chances[0] ?? 0)],
		[
			"Half or more",
			formatChance(getChanceOfAtLeast(chances, Math.ceil(total / 2))),
		],
		["Wasted damage", formatNumber(wasted)],
		[
			"Activations needed",
			Number.isFinite(activations) ? formatNumber(activations) : "–",
		],
	];
	if (cost && pointsLost !== null) {
		statistics.push(["Points return", formatChance(pointsLost / cost)]);
	}
	for (const [name, wounds] of ownLosses) {
		if (wounds === 0) continue;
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
