"use client";

import { useLayoutEffect, useRef, useState } from "react";
import {
	formatChance,
	getChanceOfAtLeast,
	type Outcome,
} from "@/battle/outcome";
import { getModelGroups } from "@/battle/simulation";
import type { BattleUnit } from "@/battle/types";
import { useTooltip } from "@/components/ui/tooltip";
import type { GroupResult, SimulationResult } from "@/simulation/types";
import {
	type Caption,
	isSameCaptions,
	placeCaptions,
	shortenName,
} from "./captions";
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
	const rowRef = useRef<HTMLDivElement>(null);
	const [captions, setCaptions] = useState<Caption[]>([]);
	// Models with wargear, such as shield drones, have a group of their own.
	const names = new Map(
		getModelGroups(defender).map(({ id, name }) => [id, name]),
	);
	const named = result.groups.map((group) => ({
		group,
		name: names.get(group.id) ?? "Model",
	}));
	const groups = named.map((each, index) => ({
		...each,
		shortName: shortenName(each.name, named[index - 1]?.name),
	}));

	// The groups and their names can change with every result.
	useLayoutEffect(() => {
		if (rowRef.current) setCaptions(keepIfSame(fitCaptions(rowRef.current)));
	});
	useLayoutEffect(() => {
		const row = rowRef.current;
		if (!row) return;
		const refit = () => setCaptions(keepIfSame(fitCaptions(row)));
		const observer = new ResizeObserver(refit);
		observer.observe(row);
		// The names get wider once the font has loaded.
		document.fonts.addEventListener("loadingdone", refit);
		return () => {
			observer.disconnect();
			document.fonts.removeEventListener("loadingdone", refit);
		};
	}, []);

	return (
		<Card title={`Chance per ${noun}`} wide>
			{/* From the bottom up, so that the gauges line up whether or not there's room for numbers above them. */}
			<div ref={rowRef} className="flex items-end gap-4">
				{groups.map(({ group, name, shortName }, index) => (
					<Group
						key={group.id}
						name={name}
						shortName={shortName}
						caption={captions[index]}
						group={group}
						noun={noun}
					/>
				))}
			</div>
		</Card>
	);
}

/** Keeps the captions that a chart has if they haven't changed, so that it isn't drawn again. */
const keepIfSame = (next: Caption[]) => (current: Caption[]) =>
	isSameCaptions(current, next) ? current : next;

/** The captions that the groups in this row have room for, from how wide the groups and their names are. */
function fitCaptions(row: HTMLElement): Caption[] {
	const left = row.getBoundingClientRect().left;
	const measure = (element: Element | null) =>
		element ? Math.ceil(element.getBoundingClientRect().width) : 0;
	return placeCaptions(
		Array.from(row.children, (figure) => {
			const { left: start, right: end } = figure.getBoundingClientRect();
			return {
				start: start - left,
				end: end - left,
				full: measure(figure.querySelector("[data-name=full]")),
				short: measure(figure.querySelector("[data-name=short]")),
			};
		}),
	);
}

interface GroupProps {
	name: string;
	/** The name without the words that it shares with the group before. */
	shortName: string;
	/** Until the row is measured, the full name, cut off where its room ends. */
	caption?: Caption;
	group: GroupResult;
	noun: Outcome["noun"];
}

function Group({ name, shortName, caption, group, noun }: GroupProps) {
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
			aria-label={name}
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
							{/* Narrow cells have a narrower number, and thin ones none. */}
							<span className="hidden font-stretch-75% @min-[1.5rem]:block @min-[2.5rem]:font-stretch-100%">
								{formatChance(chance)}
							</span>
							<Gauge chance={chance} className="h-12" />
						</div>
					);
				})}
			</div>
			{/* The name can use half of the gap to the next group too. */}
			<figcaption
				style={{ marginLeft: -(caption?.shift ?? 0) }}
				className="mt-1.5 -mr-2 truncate text-sm text-muted-foreground"
			>
				{caption?.isShort ? shortName : name}
			</figcaption>
			{/* How wide both names are, for the captions to fit. */}
			<div
				aria-hidden="true"
				className="h-0 overflow-hidden text-sm whitespace-nowrap"
			>
				<span data-name="full">{name}</span>
				<span data-name="short">{shortName}</span>
			</div>
		</figure>
	);
}
