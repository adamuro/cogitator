import { formatCount, getQuartiles, type Outcome } from "@/battle/outcome";
import type { Repeats } from "@/simulation/repeats";
import { LineChart } from "./line-chart";

interface RepeatChartProps {
	repeats: Repeats;
	isOutdated: boolean;
}

/** Shows how the unit shrinks over several activations like this one. */
export function RemainingChart({
	repeats,
	outcome,
	isOutdated,
}: RepeatChartProps & { outcome: Outcome }) {
	const { noun, total } = outcome;
	const losses = noun === "model" ? repeats.slain : repeats.damage;
	const left = (lost: number) => Math.max(0, total - lost);
	const quartiles = losses.map(({ chances }) => getQuartiles(chances));

	return (
		<LineChart
			title={`${noun === "model" ? "Models" : "Wounds"} left`}
			numbers={getNumbers(repeats)}
			label="activations"
			lines={[
				{
					id: "left",
					name: "average",
					color: "var(--primary)",
					values: [total, ...losses.map(({ mean }) => left(mean))],
					range: {
						// From Q1 to Q3.
						name: "half the time",
						// The most losses leave the fewest models.
						low: [total, ...quartiles.map(([, , q3]) => left(q3))],
						high: [total, ...quartiles.map(([q1]) => left(q1))],
					},
				},
			]}
			highest={total}
			isChance={false}
			describe={describe}
			isOutdated={isOutdated}
		/>
	);
}

/** Shows how likely it is that several activations like this one destroy the unit. */
export function DestroyedChart({ repeats, isOutdated }: RepeatChartProps) {
	return (
		<LineChart
			title="Chance destroyed"
			numbers={getNumbers(repeats)}
			label="activations"
			lines={[
				{
					id: "destroyed",
					name: "destroyed",
					color: "var(--primary)",
					values: [0, ...repeats.destroyed],
					isFilled: true,
				},
			]}
			highest={1}
			isChance
			describe={describe}
			hasEndLabel
			isOutdated={isOutdated}
		/>
	);
}

/** The activations, starting before the first one. */
function getNumbers({ destroyed }: Repeats): number[] {
	return Array.from({ length: destroyed.length + 1 }, (_, index) => index);
}

function describe(activations: number): string {
	return activations
		? `After ${formatCount(activations, "activation")}`
		: "Before attacking";
}
