import {
	formatMeasure,
	formatResult,
	getChanceOfAtLeast,
	NEGLIGIBLE_CHANCE,
	type Outcome,
} from "@/battle/outcome";
import { type Line, LineChart } from "./line-chart";
import type { PartSummary } from "./parts";

/** Huge results only show every second number, or fewer. */
const MAX_POINTS = 100;

interface AtLeastChartProps {
	outcome: Outcome;
	/** The name of all parts together, such as "all weapons". */
	all: string;
	parts: Pick<PartSummary, "id" | "name" | "color" | "slain" | "damage">[];
}

/** Shows how likely it is to reach each result, with all weapons or units together and with each one. */
export function AtLeastChart({ outcome, all, parts }: AtLeastChartProps) {
	const { chances, noun, verb } = outcome;
	const possible = Array.from(chances.keys())
		.slice(1)
		// Less likely results only make the line longer.
		.filter(
			(number) => getChanceOfAtLeast(chances, number) >= NEGLIGIBLE_CHANCE,
		);
	const step = Math.ceil(possible.length / MAX_POINTS);
	const numbers = possible.filter(
		(_, index) => index % step === 0 || index === possible.length - 1,
	);
	if (numbers.length < 2) return null;

	const getValues = (results: number[]) =>
		numbers.map((number) => getChanceOfAtLeast(results, number));
	const isSplit = parts.length > 1;
	const lines: Line[] = [
		{
			id: "all",
			name: all,
			// Later parts can have a colour close to the one of the results.
			color: isSplit ? "var(--foreground)" : "var(--primary)",
			values: getValues(chances),
			isFilled: true,
		},
	];
	if (isSplit) {
		for (const { id, name, color, slain, damage } of parts) {
			const results = noun === "model" ? slain : damage;
			lines.push({ id, name, color, values: getValues(results.chances) });
		}
	}

	return (
		<LineChart
			title="Chance of at least"
			numbers={numbers}
			label={formatMeasure(noun, verb)}
			lines={lines}
			highest={1}
			isChance
			describe={(number) => `At least ${formatResult(number, noun, verb)}`}
			wide
		/>
	);
}
