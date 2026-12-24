"use client";

import { getOwnLosses } from "@/battle/attackers";
import type { ColorSlots } from "@/battle/colors";
import { getOutcomes, type Outcome } from "@/battle/outcome";
import { getPoints } from "@/battle/points";
import type { BattleAnalysis } from "@/hooks/analysis";
import { getActivationsNeeded } from "@/simulation/repeats";
import { AtLeastChart } from "./at-least-chart";
import { AttackChart } from "./attack-chart";
import { Cards } from "./card";
import { DamageChart } from "./damage-chart";
import { LossChart } from "./loss-chart";
import { DestroyedChart, RemainingChart } from "./repeat-charts";
import { ResultCard } from "./result-card";
import { Statistics } from "./statistics";
import { StepCard } from "./step-card";
import { WeaponTable } from "./weapon-table";
import { getWeaponSummaries } from "./weapons";

interface ResultsProps {
	/** What the first card is called. */
	title: string;
	analysis: BattleAnalysis;
	colors: ColorSlots;
	/** What the player measures the result in, or null for what's most useful. */
	noun: Outcome["noun"] | null;
	onChooseNoun: (noun: Outcome["noun"]) => void;
	/** Set while a newer battle is simulated. */
	isOutdated: boolean;
}

/** What one unit does to its target. */
export function Results({
	title,
	analysis,
	colors,
	noun,
	onChooseNoun,
	isOutdated,
}: ResultsProps) {
	const { battle, fight, result, repeats } = analysis;
	const { attacker, defender } = battle;
	const outcomes = getOutcomes(result);
	const outcome = outcomes.find((other) => other.noun === noun) ?? outcomes[0];
	const weapons = getWeaponSummaries(analysis, colors);
	if (!attacker || !defender || !outcome) return null;

	return (
		<Cards isOutdated={isOutdated}>
			<ResultCard
				title={title}
				defender={defender}
				result={result}
				outcome={outcome}
				onChoose={onChooseNoun}
				isOutdated={isOutdated}
			/>
			<StepCard result={result} weapons={weapons} />
			<AttackChart parts={weapons} />
			{weapons.length > 1 && (
				<DamageChart title="Damage by weapon" parts={weapons} />
			)}
			<WeaponTable weapons={weapons} fight={fight} result={result} />
			<LossChart defender={defender} result={result} outcome={outcome} />
			<AtLeastChart outcome={outcome} all="all weapons" parts={weapons} />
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
			<Statistics
				defender={defender}
				result={result}
				outcome={outcome}
				cost={getPoints(attacker)}
				ownLosses={getOwnLosses([
					{ unit: attacker, weapons: fight.attack.weapons, chance: 1 },
				])}
				activations={getActivationsNeeded(fight, result)}
			/>
		</Cards>
	);
}
