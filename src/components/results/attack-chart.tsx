"use client";

import { formatChance, formatNumber } from "@/battle/outcome";
import { useTooltip } from "@/components/ui/tooltip";
import type { Step } from "@/simulation/types";
import { Card } from "./card";
import { Legend } from "./legend";
import { STEP_LABELS } from "./steps";
import type { WeaponSummary } from "./weapons";

/** The steps before damage, when attacks are still counted. */
const STAGES = [
	"attacks",
	"hits",
	"wounds",
	"unsaved",
] as const satisfies Step[];

/** Shows how many attacks are left after each roll, and which weapons they're from. */
export function AttackChart({ weapons }: { weapons: WeaponSummary[] }) {
	const getTooltip = useTooltip();
	const stages = STAGES.map((key) => ({
		key,
		label: STEP_LABELS[key],
		total: weapons.reduce((sum, weapon) => sum + weapon[key].mean, 0),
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
								<span className="block text-muted-foreground text-sm">
									{before ? formatChance(total / before) : ""}
								</span>
							</div>
							<div className="flex h-6 items-center gap-0.5">
								{weapons.map((weapon) => (
									<div
										key={weapon.id}
										{...getTooltip([
											formatNumber(weapon[key].mean),
											`${label.toLowerCase()} with ${weapon.name}`,
										])}
										className="h-full transition-[width] duration-300 last-of-type:rounded-r-[4px] hover:brightness-125"
										style={{
											width: `${(weapon[key].mean / longest) * 85}%`,
											backgroundColor: weapon.color,
										}}
									/>
								))}
								<span className="pl-2 font-medium">{formatNumber(total)}</span>
							</div>
						</li>
					);
				})}
			</ol>
			{weapons.length > 1 && <Legend items={weapons} />}
		</Card>
	);
}
