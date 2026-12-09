import type { ReactNode } from "react";
import {
	formatChance,
	formatNumber,
	formatRange,
	getChanceOfAtLeast,
	getMostLikely,
	getQuartiles,
} from "@/battle/outcome";
import { cn } from "@/lib/utils";
import type { Distribution } from "@/simulation/types";

export interface Figure {
	/** Lower case, unless it's a name. */
	label: string;
	value: string;
	/** What the value is out of. */
	total?: number;
	/** Takes two columns on phones, for a label too long for one. */
	isWide?: boolean;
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

/** Columns for phones narrower than 22rem, which have no room for four. */
const NARROW_COLUMNS: Record<number, string> = {
	2: "grid-cols-2",
	3: "grid-cols-3",
};

/** Columns for other phones. Four take the room their labels need, and share the rest between them. */
const COLUMNS: Record<number, string> = {
	3: "min-[22rem]:grid-cols-3",
	4: "min-[22rem]:grid-cols-[repeat(4,auto)] min-[22rem]:justify-between min-[22rem]:gap-x-2",
};

/** How many rows the figures take in the given number of columns, and how many places the last row leaves empty. */
function lay(figures: Figure[], columns: number) {
	let rows = 1;
	let filled = 0;
	for (const { isWide } of figures) {
		const span = isWide ? 2 : 1;
		if (filled + span > columns) {
			rows++;
			filled = 0;
		}
		filled += span;
	}
	return { rows, empty: columns - filled };
}

/** Of two numbers of columns, the one whose figures take fewer rows, or else leave fewer empty places in the last. */
function countColumns(figures: Figure[], fewer: number, more: number) {
	const few = lay(figures, fewer);
	const many = lay(figures, more);
	const isMoreBetter =
		many.rows < few.rows || (many.rows === few.rows && many.empty < few.empty);
	return isMoreBetter ? more : fewer;
}

/**
 * Numbers in a row, each with what it means below it. Phones show them in columns instead, under the main one, with
 * as many columns as keep a number from being left alone in the last row. Three columns line up with the steps of the
 * attacks.
 */
export function Figures({ figures, main }: FiguresProps) {
	const narrowColumns = countColumns(figures, 2, 3);
	const columns = countColumns(figures, 3, 4);
	return (
		<dl
			className={cn(
				"grid items-start gap-x-1.5 gap-y-4 sm:flex sm:flex-wrap sm:items-end sm:justify-start sm:gap-x-8",
				NARROW_COLUMNS[narrowColumns],
				COLUMNS[columns],
			)}
		>
			{main && (
				<Item figure={main} className="col-span-full sm:mr-2">
					<span className="text-5xl leading-[0.8] font-bold font-stretch-115%">
						{main.value}
					</span>
				</Item>
			)}
			{figures.map((figure) => (
				<Item
					key={figure.label}
					figure={figure}
					className={figure.isWide ? "col-span-2" : undefined}
				>
					<span className="text-xl leading-tight font-semibold">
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
		<div className={cn("flex flex-col-reverse gap-1", className)}>
			{/* A label too long for its column on a phone takes two lines. */}
			<dt className="text-xs leading-tight text-muted-foreground sm:whitespace-nowrap">
				{figure.label}
			</dt>
			<dd className="whitespace-nowrap">
				{children}
				{figure.total !== undefined && (
					<span className="text-sm text-muted-foreground">
						{" "}
						/ {figure.total.toLocaleString("en-GB")}
					</span>
				)}
			</dd>
		</div>
	);
}
