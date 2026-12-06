"use client";

import {
	NEGLIGIBLE_CHANCE,
	formatChance,
	formatRange,
	getChanceOfAtLeast,
	getQuartiles,
} from "@/battle/outcome";
import { useTitledTooltip, useTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { XAxis, YAxis, getTicks } from "./axis";
import { Legend } from "./legend";
import { MAX_DOTS, Path } from "./line-chart";
import { NumberTable } from "./number-table";
import { ChartOrTable } from "./table-toggle";

/** More results than this are put together in ranges. */
const MAX_COLUMNS = 100;
/** The line stands apart from the columns, and from the colours of the weapons. */
const AT_LEAST_COLOR = "var(--foreground)";

interface DistributionChartProps {
	/** The chance of each exact result, indexed by that result. */
	chances: number[];
	/** What the results count, such as "models slain". */
	label: string;
	/** Describes a result, such as "3 models slain". */
	describe: (result: string) => string;
	isTable: boolean;
}

/**
 * Shows the chance of each exact result as a column, and the chance of at least that result as a line
 * over the columns. Below them is where the middle half of the results are.
 */
export function DistributionChart({
	chances,
	label,
	describe,
	isTable,
}: DistributionChartProps) {
	const columns = getColumns(chances);
	const exactly = columns.some(({ first, last }) => first !== last)
		? "between"
		: "exactly";

	return (
		<ChartOrTable
			isTable={isTable}
			chart={
				<>
					<div className="flex min-h-60 grow basis-0 flex-col">
						<Plot
							chances={chances}
							columns={columns}
							label={label}
							describe={describe}
							exactly={exactly}
						/>
					</div>
					<Legend
						items={[
							{ id: "exactly", name: exactly, color: "var(--primary)" },
							{
								id: "at-least",
								name: "at least",
								color: AT_LEAST_COLOR,
								mark: "line",
							},
							{
								id: "half",
								name: "half the time",
								color: "var(--primary)",
								mark: "band",
							},
							{
								id: "median",
								name: "median",
								color: "var(--foreground)",
								mark: "tick",
							},
						]}
					/>
				</>
			}
			table={
				<NumberTable
					label={label}
					numbers={columns.map(({ label }) => label)}
					rows={[
						{
							name: exactly,
							values: columns.map(({ chance }) => formatChance(chance)),
						},
						{
							name: "at least",
							values: columns.map(({ atLeast }) => formatChance(atLeast)),
						},
					]}
				/>
			}
		/>
	);
}

interface Column {
	first: number;
	last: number;
	/** Such as "3", or "120–129" for a range. */
	label: string;
	/** The chance of a result from first to last. */
	chance: number;
	/** The chance of at least first. */
	atLeast: number;
}

/**
 * The results worth showing, put together in ranges if there are too many of them. Unlikely results at
 * either end only make the chart wider.
 */
function getColumns(chances: number[]): Column[] {
	let lowest = 0;
	let below = chances[0] ?? 0;
	while (lowest < chances.length - 1 && below < NEGLIGIBLE_CHANCE) {
		lowest++;
		below += chances[lowest] ?? 0;
	}
	let highest = chances.length - 1;
	while (
		highest > lowest &&
		getChanceOfAtLeast(chances, highest) < NEGLIGIBLE_CHANCE
	) {
		highest--;
	}

	const size = Math.ceil((highest - lowest + 1) / MAX_COLUMNS);
	const columns: Column[] = [];
	for (let first = lowest; first <= highest; first += size) {
		const last = Math.min(first + size - 1, highest);
		columns.push({
			first,
			last,
			label: formatRange(first, last),
			chance: chances
				.slice(first, last + 1)
				.reduce((sum, chance) => sum + chance, 0),
			atLeast: getChanceOfAtLeast(chances, first),
		});
	}
	return columns;
}

interface PlotProps {
	chances: number[];
	columns: Column[];
	label: string;
	describe: (result: string) => string;
	exactly: string;
}

function Plot({ chances, columns, label, describe, exactly }: PlotProps) {
	const getTooltip = useTitledTooltip();
	const count = columns.length;
	// The line starts close to 100%, and the columns are on the same scale.
	const ticks = getTicks(1, true);
	const getBottom = (chance: number) => `${chance * 100}%`;
	const hasDots = count <= MAX_DOTS;
	// Each point is in the middle of its column.
	const points = columns.map(
		({ atLeast }, index) => `${index + 0.5} ${100 - atLeast * 100}`,
	);
	const getCenter = (result: number) => {
		const index = columns.findIndex(({ last }) => result <= last);
		return `${((Math.max(0, index) + 0.5) / count) * 100}%`;
	};

	return (
		<figure aria-label={label} className="flex flex-1 flex-col">
			<div className="mt-3 flex flex-1">
				<YAxis ticks={ticks} getBottom={getBottom} format={formatChance}>
					<svg
						viewBox={`0 0 ${count} 100`}
						preserveAspectRatio="none"
						aria-hidden="true"
						className="pointer-events-none absolute inset-0 z-10 size-full overflow-visible"
					>
						<Path points={points} stroke={AT_LEAST_COLOR} />
					</svg>
					<div className="absolute inset-0 flex">
						{columns.map(({ first, label: result, chance, atLeast }) => (
							<div
								key={first}
								{...getTooltip({
									title: describe(result),
									rows: [
										[formatChance(chance), exactly, "var(--primary)"],
										[
											formatChance(atLeast),
											`at least ${first}`,
											AT_LEAST_COLOR,
										],
									],
								})}
								className="group relative flex flex-1 items-end justify-center"
							>
								<div className="absolute inset-y-0 left-1/2 w-px bg-muted-foreground/40 opacity-0 group-hover:opacity-100" />
								<div
									className="relative w-3/5 max-w-10 rounded-t-[3px] bg-primary transition-[height] duration-300 group-hover:brightness-125"
									style={{ height: getBottom(chance) }}
								/>
								{/* Above the line, so that the line goes into the dots. */}
								<span
									className={cn(
										"-translate-x-1/2 absolute left-1/2 z-20 size-2 translate-y-1/2 rounded-full ring-2 ring-card transition-[bottom,scale] duration-300 group-hover:scale-125",
										!hasDots && "opacity-0 group-hover:opacity-100",
									)}
									style={{
										bottom: getBottom(atLeast),
										backgroundColor: AT_LEAST_COLOR,
									}}
								/>
							</div>
						))}
					</div>
				</YAxis>
			</div>
			<div className="mt-2.5 ml-10">
				<HalfTheTime chances={chances} getCenter={getCenter} />
			</div>
			<XAxis
				labels={columns.map(({ label: result }) => result)}
				title={label}
				className="pt-2"
			/>
		</figure>
	);
}

interface HalfTheTimeProps {
	chances: number[];
	/** Where a result is, from the left. */
	getCenter: (result: number) => string;
}

/** A pill under the columns from Q1 to Q3, where half of all results are, with the median on it. */
function HalfTheTime({ chances, getCenter }: HalfTheTimeProps) {
	const getTooltip = useTooltip();
	const [q1, median, q3] = getQuartiles(chances);

	return (
		<div
			{...getTooltip(
				[formatRange(q1, q3), "half the time"],
				[`${median}`, "median"],
			)}
			className="relative h-2.5"
		>
			{/* The ends stick out by half the height, so that they're round around the results. */}
			<div
				className="absolute inset-y-0 rounded-full bg-primary/40 transition-[left,width] duration-300"
				style={{
					left: `calc(${getCenter(q1)} - 0.3125rem)`,
					width: `calc(${getCenter(q3)} - ${getCenter(q1)} + 0.625rem)`,
				}}
			/>
			<div
				className="-inset-y-1 -translate-x-1/2 absolute w-0.5 rounded-full bg-foreground transition-[left] duration-300"
				style={{ left: getCenter(median) }}
			/>
		</div>
	);
}
