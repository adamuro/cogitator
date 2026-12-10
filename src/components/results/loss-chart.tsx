"use client";

import {
	formatChance,
	getChanceOfAtLeast,
	type Outcome,
} from "@/battle/outcome";
import { getModelGroups } from "@/battle/simulation";
import type { BattleUnit } from "@/battle/types";
import { useTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { GroupResult, SimulationResult } from "@/simulation/types";
import { Card } from "./card";
import { Gauge } from "./gauge";

/** More cells than this are too narrow for a number. */
const MAX_LABELS = 12;
/** More cells than this would be too thin to see, so neighbouring ones are put together. */
const MAX_CELLS = 60;

interface LossChartProps {
	defender: BattleUnit;
	result: SimulationResult;
	outcome: Outcome;
}

/** Shows how likely it is that each model is slain, or that each wound is lost. */
export function LossChart({ defender, result, outcome }: LossChartProps) {
	const { noun } = outcome;
	// Models with wargear, such as shield drones, have a group of their own.
	const names = new Map(
		getModelGroups(defender).map(({ id, name }) => [id, name]),
	);

	return (
		<Card title={`Chance per ${noun}`} wide>
			<div className="flex gap-4">
				{result.groups.map((group) => (
					<Group
						key={group.id}
						name={names.get(group.id) ?? "Model"}
						group={group}
						noun={noun}
					/>
				))}
			</div>
		</Card>
	);
}

interface GroupProps {
	name: string;
	group: GroupResult;
	noun: Outcome["noun"];
}

function Group({ name, group, noun }: GroupProps) {
	const getTooltip = useTooltip();
	const isModel = noun === "model";
	const count = isModel ? group.models : group.models * group.wounds;
	const { chances } = isModel ? group.slain : group.damage;
	// Each cell stands for losing this many, or more.
	const step = Math.ceil(count / MAX_CELLS);
	const cells = Array.from({ length: Math.ceil(count / step) }, (_, index) =>
		Math.min(count, (index + 1) * step),
	);

	return (
		<figure style={{ flexGrow: count }} className="min-w-0 basis-0">
			<div className={cn("flex", cells.length <= 30 ? "gap-1" : "gap-px")}>
				{cells.map((lost) => {
					const chance = getChanceOfAtLeast(chances, lost);
					const losses = lost < count ? `${lost} or more` : `all ${count}`;
					return (
						<div
							key={lost}
							{...getTooltip([
								formatChance(chance),
								`chance to lose ${count > 1 ? losses : `the ${name}`}`,
							])}
							className="@container w-0 flex-1 text-center text-xs"
						>
							{cells.length <= MAX_LABELS && (
								// Narrow cells have no room for a number.
								<span className="invisible @min-[2.5rem]:visible">
									{formatChance(chance)}
								</span>
							)}
							<Gauge chance={chance} className="h-12" />
						</div>
					);
				})}
			</div>
			<figcaption className="mt-1.5 truncate text-sm text-muted-foreground">
				{name}
			</figcaption>
		</figure>
	);
}
