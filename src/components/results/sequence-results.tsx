"use client";

import { getAttackersPoints, getOwnLosses } from "@/battle/attackers";
import type { ColorSlots } from "@/battle/colors";
import { getOutcomes, type Outcome } from "@/battle/outcome";
import type { SequenceAnalysis } from "@/hooks/analysis";
import { GoneChart, LeftChart } from "./after-charts";
import { AtLeastChart } from "./at-least-chart";
import { AttackChart } from "./attack-chart";
import { AttackerTable } from "./attacker-table";
import { getAttackerParts } from "./attackers";
import { Cards } from "./card";
import { DamageChart } from "./damage-chart";
import { LossChart } from "./loss-chart";
import { ResultCard } from "./result-card";
import { Statistics } from "./statistics";

interface SequenceResultsProps {
	analysis: SequenceAnalysis;
	/** The colours of the attackers, by their keys. */
	colors: ColorSlots;
	/** What the player measures the result in, or null for what's most useful. */
	noun: Outcome["noun"] | null;
	onChooseNoun: (noun: Outcome["noun"]) => void;
	/** Set while newer attacks are simulated. */
	isOutdated: boolean;
}

/** What several units do to the same target: all of them together, one after the other and each on its own. */
export function SequenceResults({
	analysis,
	colors,
	noun,
	onChooseNoun,
	isOutdated,
}: SequenceResultsProps) {
	const { attacks, fights, sequence, alone } = analysis;
	const { total, after } = sequence;
	const defender = attacks[0]?.defender;
	const outcomes = getOutcomes(total);
	const outcome = outcomes.find((other) => other.noun === noun) ?? outcomes[0];
	if (!defender || !outcome) return null;

	const attackers = getAttackerParts(attacks, colors);
	const summaries = attackers.flatMap((attacker, place) => {
		const result = total.weapons[place];
		return result ? [{ ...result, ...attacker }] : [];
	});
	const ownResults = attackers.flatMap((attacker, place) => {
		const result = alone[place];
		return result
			? [{ ...result, ...attacker, name: `${attacker.name} alone` }]
			: [];
	});
	const ownLosses = getOwnLosses(
		attacks.flatMap(({ attacker }, place) => {
			const weapons = fights[place]?.attack.weapons;
			const chance = 1 - (total.weapons[place]?.idle ?? 0);
			return attacker && weapons ? [{ unit: attacker, weapons, chance }] : [];
		}),
	);
	const shared = { after, attackers };

	return (
		<Cards isOutdated={isOutdated}>
			<ResultCard
				title="Result"
				defender={defender}
				result={total}
				outcome={outcome}
				onChoose={onChooseNoun}
				isOutdated={isOutdated}
			/>
			<AttackerTable
				analysis={analysis}
				attackers={attackers}
				defender={defender}
				outcome={outcome}
			/>
			<LeftChart {...shared} outcome={outcome} />
			<GoneChart {...shared} />
			<AttackChart parts={summaries} />
			<DamageChart title="Damage by attacker" parts={summaries} />
			<LossChart defender={defender} result={total} outcome={outcome} />
			<AtLeastChart outcome={outcome} all="all attackers" parts={ownResults} />
			<Statistics
				defender={defender}
				result={total}
				outcome={outcome}
				cost={getAttackersPoints(attacks)}
				ownLosses={ownLosses}
			/>
		</Cards>
	);
}
