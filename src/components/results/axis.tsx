import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const CHANCE_STEPS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25, 0.5];
const COUNT_STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
const MAX_TICKS = 4;
const MAX_LABELS = 14;

/** Returns the values of the gridlines of an axis that goes from 0 to the highest value. */
export function getTicks(highest: number, isChance: boolean): number[] {
	const steps = isChance ? CHANCE_STEPS : COUNT_STEPS;
	const step =
		steps.find((step) => highest / step <= MAX_TICKS) ?? steps.at(-1) ?? 1;
	// Without the small extra, 0.3 / 0.1 is just below 3.
	const count = Math.floor(highest / step + 1e-9) + 1;
	return Array.from({ length: count }, (_, index) => index * step);
}

/** Returns which numbers of an axis are shown: every one, every second one or fewer. */
export function getLabelStep(count: number): number {
	return COUNT_STEPS.find((step) => count / step <= MAX_LABELS) ?? 5000;
}

interface YAxisProps {
	ticks: number[];
	/** Where a value is, from the bottom of the chart. */
	getBottom: (value: number) => string;
	format: (tick: number) => ReactNode;
	/** The marks of the chart, which go in front of the gridlines. */
	children: ReactNode;
}

/** The values on the left of a chart, with a gridline across the marks at each of them. */
export function YAxis({ ticks, getBottom, format, children }: YAxisProps) {
	return (
		<>
			<div className="relative w-10 text-xs text-muted-foreground">
				{ticks.map((tick) => (
					<span
						key={tick}
						className="absolute right-2 translate-y-1/2 leading-none"
						style={{ bottom: getBottom(tick) }}
					>
						{format(tick)}
					</span>
				))}
			</div>
			<div className="relative flex-1">
				{ticks.map((tick) => (
					<div
						key={tick}
						className="absolute inset-x-0 border-t"
						style={{ bottom: getBottom(tick) }}
					/>
				))}
				{children}
			</div>
		</>
	);
}

interface XAxisProps {
	/** One under each column or point, from left to right. */
	labels: string[];
	/** What the numbers mean, such as "models slain". */
	title: string;
	className?: string;
}

/** The numbers below a chart, or only some of them if there are many, and what they mean. */
export function XAxis({ labels, title, className }: XAxisProps) {
	const step = getLabelStep(labels.length);

	return (
		<>
			<div
				className={cn("flex pl-10 text-xs text-muted-foreground", className)}
			>
				{labels.map((label, index) => (
					<span
						key={label}
						className="flex w-0 flex-1 justify-center whitespace-nowrap"
					>
						{index % step === 0 && label}
					</span>
				))}
			</div>
			<p className="mt-1 text-right text-xs text-muted-foreground">{title}</p>
		</>
	);
}
