"use client";

import {
	formatChance,
	formatMeasure,
	formatNumber,
	formatRange,
	getRemains,
	type Outcome,
} from "@/battle/outcome";
import { type TooltipRow, useTooltip } from "@/components/ui/tooltip";
import type { Progress } from "@/simulation/progress";
import { Card } from "./card";
import type { Part } from "./parts";

interface AfterChartProps {
	after: Progress;
	/** In the order in which they attack. */
	attackers: Part[];
}

/** Shows how much of the target is left after each attacker. */
export function LeftChart({
	after,
	attackers,
	outcome,
}: AfterChartProps & { outcome: Outcome }) {
	const { noun, total } = outcome;
	const remains = getRemains(after, outcome);

	return (
		<MeterCard
			title={`${noun === "model" ? "Models" : "Wounds"} left after each attacker`}
			meters={attackers.map((attacker, place) => {
				const { mean, low, high } = remains[place] ?? {
					mean: total,
					low: total,
					high: total,
				};
				return {
					...attacker,
					value: formatNumber(mean),
					share: mean / total,
					rows: [
						[formatNumber(mean), `${formatMeasure(noun)} left on average`],
						[formatRange(low, high), "half the time"],
					],
				};
			})}
		/>
	);
}

/** Shows how likely it is that the target is destroyed by then, after each attacker. */
export function GoneChart({ after, attackers }: AfterChartProps) {
	return (
		<MeterCard
			title="Chance destroyed after each attacker"
			meters={attackers.map((attacker, place) => {
				const chance = after.destroyed[place] ?? 0;
				const before = after.destroyed[place - 1] ?? 0;
				return {
					...attacker,
					value: formatChance(chance),
					share: chance,
					rows: [
						[formatChance(chance), "destroyed by then"],
						[formatChance(chance - before), `destroyed by ${attacker.name}`],
					],
				};
			})}
		/>
	);
}

/** A bar that can be filled, with its value. */
interface Meter extends Part {
	value: string;
	/** How far it's filled, from 0 to 1. */
	share: number;
	/** What its tooltip says. */
	rows: TooltipRow[];
}

function MeterCard({ title, meters }: { title: string; meters: Meter[] }) {
	const getTooltip = useTooltip();

	return (
		<Card title={title}>
			<ol className="flex flex-1 flex-col justify-around gap-4">
				{meters.map(({ id, name, color, value, share, rows }) => (
					<li key={id}>
						<div className="flex justify-between gap-4">
							<span className="flex items-baseline gap-2">
								<span
									className="size-2.5 shrink-0 rounded-full"
									style={{ backgroundColor: color }}
								/>
								{name}
							</span>
							<span className="font-medium">{value}</span>
						</div>
						<div
							{...getTooltip(...rows)}
							className="mt-1 h-5 overflow-hidden rounded-r-[4px] bg-accent hover:brightness-125"
						>
							<div
								className="h-full rounded-r-[4px] bg-primary transition-[width] duration-300"
								style={{ width: `${share * 100}%` }}
							/>
						</div>
					</li>
				))}
			</ol>
		</Card>
	);
}
