"use client";

import { formatChance, formatNumber } from "@/battle/outcome";
import { useTitledTooltip } from "@/components/ui/tooltip";
import type { Step } from "@/simulation/types";
import { Card } from "./card";
import { Legend } from "./legend";
import type { PartSummary } from "./parts";
import { STEP_LABELS } from "./steps";

/** The steps before damage, when attacks are still counted. */
const STAGES = [
	"attacks",
	"hits",
	"wounds",
	"unsaved",
] as const satisfies Step[];

/** Shows how many attacks are left after each roll, and which weapons or units they're from. */
export function AttackChart({ parts }: { parts: PartSummary[] }) {
	const getTooltip = useTitledTooltip();
	const stages = STAGES.map((key) => ({
		key,
		label: STEP_LABELS[key],
		total: parts.reduce((sum, part) => sum + part[key].mean, 0),
	}));
	const longest = Math.max(...stages.map(({ total }) => total));

	return (
		<Card title="Attacks">
			<ol className="grid flex-1 grid-cols-[auto_minmax(0,1fr)] content-around items-center gap-x-4 gap-y-3">
				{stages.map(({ key, label, total }, index) => {
					const before = stages[index - 1]?.total;
					return (
						<li key={key} className="contents">
							<div className="leading-tight">
								{label}
								<span className="block text-sm text-muted-foreground">
									{before ? formatChance(total / before) : ""}
								</span>
							</div>
							<div className="flex h-6 items-center gap-0.5">
								{parts.map((part) => (
									<div
										key={part.id}
										{...getTooltip({
											title: part.name,
											rows: [
												[formatNumber(part[key].mean), label.toLowerCase()],
											],
										})}
										className="h-full transition-[width] duration-300 last-of-type:rounded-r-[4px] hover:brightness-125"
										style={{
											width: `${(part[key].mean / longest) * 85}%`,
											backgroundColor: part.color,
										}}
									/>
								))}
								<span className="pl-2 font-medium">{formatNumber(total)}</span>
							</div>
						</li>
					);
				})}
			</ol>
			{parts.length > 1 && <Legend items={parts} />}
		</Card>
	);
}
