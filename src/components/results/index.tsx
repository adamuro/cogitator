"use client";

import type { ColorSlots } from "@/battle/colors";
import { type Outcome, getOutcomes } from "@/battle/outcome";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { BattleAnalysis } from "@/hooks/analysis";
import { cn } from "@/lib/utils";
import { useState } from "react";
import { AtLeastChart } from "./at-least-chart";
import { AttackChart } from "./attack-chart";
import { DamageChart } from "./damage-chart";
import { LossChart } from "./loss-chart";
import { DestroyedChart, RemainingChart } from "./repeat-charts";
import { ResultCard } from "./result-card";
import { Statistics } from "./statistics";
import { StepCard } from "./step-card";
import { WeaponTable } from "./weapon-table";
import { getWeaponSummaries } from "./weapons";

interface ResultsProps {
	analysis: BattleAnalysis;
	colors: ColorSlots;
	/** Set while a newer battle is simulated. */
	isOutdated: boolean;
}

export function Results({ analysis, colors, isOutdated }: ResultsProps) {
	const { battle, fight, result, repeats } = analysis;
	const [noun, setNoun] = useState<Outcome["noun"] | null>(null);
	const outcomes = getOutcomes(result);
	const outcome = outcomes.find((other) => other.noun === noun) ?? outcomes[0];
	const weapons = getWeaponSummaries(analysis, colors);
	if (!battle.defender || !outcome) return null;

	return (
		<TooltipProvider>
			<div
				className={cn(
					"flex flex-wrap gap-3 p-3 transition-opacity duration-300",
					// Fades if a new result takes long, so that the old one isn't mistaken for it.
					isOutdated && "opacity-50 delay-300",
				)}
			>
				<ResultCard
					defender={battle.defender}
					result={result}
					outcome={outcome}
					onChoose={setNoun}
				/>
				<StepCard result={result} weapons={weapons} />
				<AttackChart weapons={weapons} />
				{weapons.length > 1 && <DamageChart weapons={weapons} />}
				<WeaponTable weapons={weapons} fight={fight} result={result} />
				<LossChart
					defender={battle.defender}
					result={result}
					outcome={outcome}
				/>
				<AtLeastChart outcome={outcome} weapons={weapons} />
				{repeats?.value && (
					<>
						<RemainingChart
							repeats={repeats.value}
							outcome={outcome}
							isOutdated={repeats.battle !== battle}
						/>
						<DestroyedChart
							repeats={repeats.value}
							isOutdated={repeats.battle !== battle}
						/>
					</>
				)}
				<Statistics analysis={analysis} outcome={outcome} />
			</div>
		</TooltipProvider>
	);
}
