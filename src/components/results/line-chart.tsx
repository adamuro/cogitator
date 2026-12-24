"use client";

import { type CSSProperties, useState } from "react";
import { formatChance, formatNumber, formatRange } from "@/battle/outcome";
import { type TooltipRow, useTitledTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { getTicks, XAxis, YAxis } from "./axis";
import { Card } from "./card";
import { Legend, type LegendItem } from "./legend";
import { type NumberRow, NumberTable } from "./number-table";
import { ChartOrTable, TableToggle } from "./table-toggle";

/** Lines with more points than this only show them on hover. */
export const MAX_DOTS = 12;

/** Every line of the chance of at least a result: it stands apart from the results colour and from the colours of the weapons. */
export const AT_LEAST_COLOR = "var(--foreground)";

export interface Line {
	id: string;
	/** Lower case, unless it's a name. */
	name: string;
	color: string;
	/** One value for each number of the x axis. */
	values: number[];
	/** Where the values usually are, drawn as a band around the line. */
	range?: { name: string; low: number[]; high: number[] };
	/** Fills the area under the line. */
	isFilled?: boolean;
}

interface LineChartProps {
	title: string;
	/** The numbers of the x axis, from left to right. */
	numbers: number[];
	/** What the numbers mean, such as "activations". */
	label: string;
	/** The first line is the most important one. */
	lines: Line[];
	/** The top of the y axis. */
	highest: number;
	/** Whether the values are chances. Otherwise, they're counts. */
	isChance: boolean;
	/** The title of the tooltip of each number. */
	describe: (number: number) => string;
	/** Shows the last value of the first line next to it. */
	hasEndLabel?: boolean;
	wide?: boolean;
	isOutdated?: boolean;
}

type ContentProps = Omit<LineChartProps, "title" | "wide" | "isOutdated">;

/** Shows how values change from one number to the next, or shows them in a table. */
export function LineChart({
	title,
	wide,
	isOutdated,
	...props
}: LineChartProps) {
	const [isTable, setIsTable] = useState(false);
	const legend = props.lines.flatMap(
		({ id, name, color, range }): LegendItem[] => {
			const line: LegendItem = { id, name, color, mark: "line" };
			return range
				? [line, { id: `${id}-range`, name: range.name, color, mark: "band" }]
				: [line];
		},
	);

	return (
		<Card
			title={title}
			wide={wide}
			isOutdated={isOutdated}
			action={<TableToggle isTable={isTable} onChange={setIsTable} />}
		>
			<ChartOrTable
				isTable={isTable}
				chart={
					<>
						<div className="flex min-h-56 grow basis-0 flex-col">
							<Plot {...props} />
						</div>
						{legend.length > 1 && <Legend items={legend} />}
					</>
				}
				table={
					<NumberTable
						label={props.label}
						numbers={props.numbers.map(String)}
						rows={getTableRows(props)}
					/>
				}
			/>
		</Card>
	);
}

function Plot({
	numbers,
	label,
	lines,
	highest,
	isChance,
	describe,
	hasEndLabel,
}: ContentProps) {
	const getTooltip = useTitledTooltip();
	const ticks = getTicks(highest, isChance);
	const getBottom = (value: number) => `${(value / highest) * 100}%`;
	// The points are in the middle of their slots, like the columns of a column chart.
	const getPoints = (values: number[]) =>
		values.map(
			(value, index) => `${index + 0.5} ${100 - (value / highest) * 100}`,
		);
	const hasDots = numbers.length <= MAX_DOTS;
	const last = numbers.length - 1;
	const endValue = lines[0]?.values[last];

	return (
		<figure aria-label={label} className="flex flex-1 flex-col">
			<div className="mt-6 flex flex-1">
				<YAxis
					ticks={ticks}
					getBottom={getBottom}
					format={(tick) => (isChance ? formatChance(tick) : tick)}
				>
					<svg
						viewBox={`0 0 ${numbers.length} 100`}
						preserveAspectRatio="none"
						aria-hidden="true"
						className="absolute inset-0 size-full overflow-visible"
					>
						{lines.map(({ id, color, values, range, isFilled }) => {
							const points = getPoints(values);
							const area = isFilled && [
								...points,
								`${last + 0.5} 100`,
								"0.5 100",
							];
							const band = range && [
								...getPoints(range.high),
								...getPoints(range.low).reverse(),
							];
							return (
								<g key={id}>
									{band && <Path points={band} fill={color} opacity={0.25} />}
									{area && <Path points={area} fill={color} opacity={0.1} />}
								</g>
							);
						})}
						{/* The first line is drawn last, so that it's on top. */}
						{[...lines].reverse().map(({ id, color, values }) => (
							<Path key={id} points={getPoints(values)} stroke={color} />
						))}
					</svg>
					{hasEndLabel && endValue !== undefined && (
						<span
							className="absolute -translate-x-1/2 pb-2 text-sm leading-none font-medium"
							style={{
								left: `${((last + 0.5) / numbers.length) * 100}%`,
								bottom: getBottom(endValue),
							}}
						>
							{isChance ? formatChance(endValue) : formatNumber(endValue)}
						</span>
					)}
					<div className="absolute inset-0 flex">
						{numbers.map((number, index) => (
							<div
								key={number}
								{...getTooltip({
									title: describe(number),
									rows: getRows(lines, index, isChance),
								})}
								className="group relative flex-1"
							>
								<div className="absolute inset-y-0 left-1/2 w-px bg-muted-foreground/50 opacity-0 group-hover:opacity-100" />
								{lines.map(({ id, color, values }) => (
									<span
										key={id}
										className={cn(
											"absolute left-1/2 size-2 -translate-x-1/2 translate-y-1/2 rounded-full ring-2 ring-card transition-[bottom,scale] duration-300 group-hover:scale-125",
											!hasDots && "opacity-0 group-hover:opacity-100",
										)}
										style={{
											bottom: getBottom(values[index] ?? 0),
											backgroundColor: color,
										}}
									/>
								))}
							</div>
						))}
					</div>
				</YAxis>
			</div>
			<XAxis labels={numbers.map(String)} title={label} className="pt-1.5" />
		</figure>
	);
}

interface PathProps {
	points: string[];
	fill?: string;
	opacity?: number;
	stroke?: string;
}

/** Changes its shape smoothly in browsers that can do it. */
export function Path({ points, fill = "none", opacity, stroke }: PathProps) {
	const d = `M${points.join("L")}${fill === "none" ? "" : "Z"}`;

	return (
		<path
			d={d}
			fill={fill}
			fillOpacity={opacity}
			stroke={stroke}
			strokeWidth={2}
			strokeLinecap="round"
			strokeLinejoin="round"
			vectorEffect="non-scaling-stroke"
			className="transition-[d] duration-300"
			style={{ d: `path("${d}")` } as CSSProperties}
		/>
	);
}

/** Every line's value at one number, and the range that it usually stays in. */
function getRows(
	lines: Line[],
	index: number,
	isChance: boolean,
): TooltipRow[] {
	return lines.flatMap(({ name, color, values, range }) => {
		const row: TooltipRow = [formatValue(values[index], isChance), name, color];
		return range
			? [row, [formatBand(range, index), range.name] satisfies TooltipRow]
			: [row];
	});
}

/** A row for each line, and for the range that it usually stays in. */
function getTableRows({ numbers, lines, isChance }: ContentProps): NumberRow[] {
	const getValues = (format: (index: number) => string) =>
		numbers.map((_, index) => format(index));
	return lines.flatMap(({ name, values, range }) => {
		const row = {
			name,
			values: getValues((index) => formatValue(values[index], isChance)),
		};
		return range
			? [
					row,
					{
						name: range.name,
						values: getValues((index) => formatBand(range, index)),
					},
				]
			: [row];
	});
}

function formatValue(value: number | undefined, isChance: boolean): string {
	return isChance ? formatChance(value ?? 0) : formatNumber(value ?? 0);
}

function formatBand(range: NonNullable<Line["range"]>, index: number): string {
	return formatRange(range.low[index] ?? 0, range.high[index] ?? 0);
}
