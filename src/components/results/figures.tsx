import {
	formatChance,
	formatNumber,
	formatRange,
	getChanceOfAtLeast,
	getMostLikely,
	getQuartiles,
} from "@/battle/outcome";
import type { Distribution } from "@/simulation/types";
import type { ReactNode } from "react";

export interface Figure {
	/** Lower case, unless it's a name. */
	label: string;
	value: string;
	/** What the value is out of. */
	total?: number;
}

/** How the results are spread around the average. */
export function getSpread({ chances, deviation }: Distribution): Figure[] {
	const [q1, median, q3] = getQuartiles(chances);
	return [
		{ label: "most likely", value: `${getMostLikely(chances)}` },
		{ label: "std. deviation", value: formatNumber(deviation) },
		// From Q1 to Q3: the middle half of all results.
		{ label: "half the time", value: formatRange(q1, q3) },
		{
			label: `at least ${median}`,
			value: formatChance(getChanceOfAtLeast(chances, median)),
		},
	];
}

interface FiguresProps {
	figures: Figure[];
	/** The figure that matters most, which comes first and is bigger. */
	main?: Figure;
}

/** Numbers in a row, each with what it means below it. */
export function Figures({ figures, main }: FiguresProps) {
	return (
		<dl className="flex flex-wrap items-end gap-x-8 gap-y-4">
			{main && (
				<Item figure={main} className="mr-2">
					<span className="font-bold text-5xl leading-[0.8] [font-stretch:115%]">
						{main.value}
					</span>
				</Item>
			)}
			{figures.map((figure) => (
				<Item key={figure.label} figure={figure}>
					<span className="font-semibold text-xl leading-tight">
						{figure.value}
					</span>
				</Item>
			))}
		</dl>
	);
}

interface ItemProps {
	figure: Figure;
	children: ReactNode;
	className?: string;
}

function Item({ figure, children, className }: ItemProps) {
	return (
		<div className={`flex flex-col-reverse gap-1 ${className ?? ""}`}>
			<dt className="whitespace-nowrap text-muted-foreground text-xs leading-tight">
				{figure.label}
			</dt>
			<dd>
				{children}
				{figure.total !== undefined && (
					<span className="text-muted-foreground text-sm">
						{" "}
						/ {figure.total.toLocaleString("en-GB")}
					</span>
				)}
			</dd>
		</div>
	);
}
