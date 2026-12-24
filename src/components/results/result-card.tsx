"use client";

import { useRef, useState } from "react";
import {
	formatChance,
	formatMeasure,
	formatNumber,
	formatResult,
	getOutcomes,
	type Outcome,
} from "@/battle/outcome";
import { getPoints, getPointsLost } from "@/battle/points";
import type { BattleUnit } from "@/battle/types";
import { Choice } from "@/components/ui/toggle";
import type { SimulationResult } from "@/simulation/types";
import { Card } from "./card";
import { DistributionChart } from "./distribution-chart";
import { type Figure, Figures, getSpread } from "./figures";
import { ResultBar } from "./result-bar";
import { TableToggle } from "./table-toggle";

interface ResultCardProps {
	title: string;
	defender: BattleUnit;
	result: SimulationResult;
	outcome: Outcome;
	/** Measures the whole result in models or in wounds. */
	onChoose: (noun: Outcome["noun"]) => void;
	/** Set while a newer result is simulated. */
	isOutdated: boolean;
}

/** The result of the whole attack, which comes first, and stays in view on phones while it's further down the page. */
export function ResultCard({
	title,
	defender,
	result,
	outcome,
	onChoose,
	isOutdated,
}: ResultCardProps) {
	const [isTable, setIsTable] = useState(false);
	const figuresRef = useRef<HTMLDivElement>(null);
	const { noun, verb, total, mean, chances } = outcome;
	const outcomes = getOutcomes(result);
	const other = outcomes.find((each) => each.noun !== noun);
	const points = getPoints(defender);
	const pointsLost = getPointsLost(defender, result);

	const main: Figure = {
		label: `${formatMeasure(noun, verb)} on average`,
		value: formatNumber(mean),
		total,
	};
	const destroyed = formatChance(result.destroyed);
	const figures: Figure[] = [
		...getSpread(outcome),
		{ label: "destroyed", value: destroyed },
	];
	if (other) {
		figures.push({
			label: formatMeasure(other.noun, other.verb),
			value: formatNumber(other.mean),
			total: other.total,
		});
	}
	if (points !== null && pointsLost !== null) {
		figures.push({
			label: "points lost",
			value: pointsLost.toFixed(0),
			total: points,
		});
	}

	return (
		<Card
			title={title}
			wide
			action={
				<div className="flex items-center gap-2">
					{outcomes.length > 1 && (
						<Choice
							label="Measure the result in"
							options={[
								{ value: "model", label: "Models" },
								{ value: "wound", label: "Wounds" },
							]}
							value={noun}
							onChange={onChoose}
						/>
					)}
					<TableToggle isTable={isTable} onChange={setIsTable} />
				</div>
			}
		>
			<div ref={figuresRef}>
				<Figures main={main} figures={figures} />
			</div>
			<ResultBar
				target={figuresRef}
				main={main}
				destroyed={destroyed}
				isOutdated={isOutdated}
			/>
			<div className="mt-6 flex grow flex-col">
				<DistributionChart
					chances={chances}
					label={formatMeasure(noun, verb)}
					describe={(count) => formatResult(count, noun, verb)}
					isTable={isTable}
				/>
			</div>
		</Card>
	);
}
