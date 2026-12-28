"use client";

import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import {
	formatChance,
	formatNumber,
	formatRange,
	getChanceOfAtLeast,
	getMostLikely,
	getQuartiles,
} from "@/battle/outcome";
import { formatFixed } from "@/lib/number";
import { cn } from "@/lib/utils";
import type { Distribution } from "@/simulation/types";
import {
	chooseFigureLayout,
	countRowColumns,
	type FigureLayout,
} from "./figure-layout";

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

/** Two rows next to the main figure, with a column for every two figures. */
const ROW_COLUMNS: Record<number, string> = {
	2: "grid-cols-[repeat(2,auto)]",
	3: "grid-cols-[repeat(3,auto)]",
	4: "grid-cols-[repeat(4,auto)]",
};

/** Screens as wide as this give every label one line. Phones show the figures in columns. */
const WIDE_SCREEN = "(min-width: 40rem)";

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
 * Numbers in a row, each with what it means below it, and the main one in front of them or above them. A card without
 * room for that shows them in two rows next to the main one, or else in columns under it, with as many columns as keep
 * a number from being left alone in the last row. Three columns line up with the steps of the attacks.
 */
export function Figures({ figures, main }: FiguresProps) {
	const ref = useRef<HTMLDivElement>(null);
	const [layout, setLayout] = useState<FigureLayout>("columns");
	const narrowColumns = countColumns(figures, 2, 3);
	const columns = countColumns(figures, 3, 4);

	// The figures can change with every result.
	useLayoutEffect(() => {
		if (ref.current) setLayout(fitFigures(ref.current));
	});
	useLayoutEffect(() => {
		const element = ref.current;
		if (!element) return;
		const refit = () => setLayout(fitFigures(element));
		const observer = new ResizeObserver(refit);
		observer.observe(element);
		// The figures get wider once the font has loaded.
		document.fonts.addEventListener("loadingdone", refit);
		return () => {
			observer.disconnect();
			document.fonts.removeEventListener("loadingdone", refit);
		};
	}, []);

	return (
		<div ref={ref}>
			<div
				className={cn(
					layout === "row" && "flex flex-wrap items-end gap-x-10 gap-y-4",
					layout === "rows" && "flex items-end gap-x-10",
					layout === "columns" && "flex flex-col gap-y-4",
				)}
			>
				{main && (
					<dl>
						<Item figure={main} isMain>
							<span className="text-5xl leading-[0.8] font-bold font-stretch-115%">
								{main.value}
							</span>
						</Item>
					</dl>
				)}
				<dl
					className={cn(
						layout === "row" && "flex items-end gap-x-8",
						layout === "rows" && [
							"grid items-end gap-x-8 gap-y-4",
							ROW_COLUMNS[countRowColumns(figures.length)],
						],
						layout === "columns" && [
							"grid items-start gap-x-1.5 gap-y-4",
							NARROW_COLUMNS[narrowColumns],
							COLUMNS[columns],
						],
					)}
				>
					{figures.map((figure) => (
						<Item
							key={figure.label}
							figure={figure}
							className={
								layout === "columns" && figure.isWide ? "col-span-2" : undefined
							}
						>
							<span className="text-xl leading-tight font-semibold">
								{figure.value}
							</span>
						</Item>
					))}
				</dl>
			</div>
		</div>
	);
}

/** The layout that the figures in this element have room for. */
function fitFigures(element: HTMLElement): FigureLayout {
	if (!window.matchMedia(WIDE_SCREEN).matches) return "columns";
	const main = element.querySelector("[data-main]");
	const figures = Array.from(
		element.querySelectorAll("[data-figure]"),
		measureFigure,
	);
	return chooseFigureLayout(
		element.clientWidth,
		main && measureFigure(main),
		figures,
	);
}

/** How wide a figure is with its value and its label on a line each. */
function measureFigure(figure: Element) {
	const range = document.createRange();
	return Math.max(
		...Array.from(figure.children, (part) => {
			range.selectNodeContents(part);
			return Math.ceil(range.getBoundingClientRect().width);
		}),
	);
}

interface ItemProps {
	figure: Figure;
	isMain?: boolean;
	children: ReactNode;
	className?: string;
}

function Item({ figure, isMain, children, className }: ItemProps) {
	return (
		<div
			data-main={isMain || undefined}
			data-figure={isMain ? undefined : true}
			className={cn("flex flex-col-reverse gap-1", className)}
		>
			{/* A label too long for its column on a phone takes two lines. */}
			<dt className="text-xs leading-tight text-muted-foreground sm:whitespace-nowrap">
				{figure.label}
			</dt>
			<dd className="whitespace-nowrap">
				{children}
				{figure.total !== undefined && (
					<span className="text-sm text-muted-foreground">
						{" "}
						/ {formatFixed(figure.total)}
					</span>
				)}
			</dd>
		</div>
	);
}
