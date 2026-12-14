"use client";

import {
	formatChance,
	getChanceOfAtLeast,
	type Outcome,
} from "@/battle/outcome";
import { getModelGroups } from "@/battle/simulation";
import type { BattleUnit } from "@/battle/types";
import { useTooltip } from "@/components/ui/tooltip";
import type { GroupResult, SimulationResult } from "@/simulation/types";
import { Card } from "./card";
import { Gauge } from "./gauge";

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
			{/* From the bottom up, so that the gauges line up whether or not there's room for numbers above them. */}
			<div className="flex items-end gap-4">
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
	const gap = cells.length <= 30 ? 4 : 1;

	return (
		// The gaps come on top of the share of the group, so that the cells of every group are as wide.
		<figure
			style={{ flexGrow: count, flexBasis: (cells.length - 1) * gap }}
			className="min-w-0"
		>
			<div className="flex items-end" style={{ gap }}>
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
							{/* Narrow cells have no room for a number. */}
							<span className="hidden @min-[2.5rem]:block">
								{formatChance(chance)}
							</span>
							<Gauge chance={chance} className="h-12" />
						</div>
					);
				})}
			</div>
			{/* The name can use half of the gap to the next group too. */}
			<figcaption className="mt-1.5 -mr-2 truncate text-sm text-muted-foreground">
				{name}
			</figcaption>
		</figure>
	);
}
