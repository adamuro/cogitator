import { formatCount, getRemains, type Outcome } from "@/battle/outcome";
import type { Progress } from "@/simulation/progress";
import { LineChart } from "./line-chart";

interface RepeatChartProps {
	repeats: Progress;
	isOutdated: boolean;
}

/** Shows how the unit shrinks over several activations like this one. */
export function RemainingChart({
	repeats,
	outcome,
	isOutdated,
}: RepeatChartProps & { outcome: Outcome }) {
	const { noun, total } = outcome;
	const remains = getRemains(repeats, outcome);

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
					values: [total, ...remains.map(({ mean }) => mean)],
					range: {
						name: "half the time",
						low: [total, ...remains.map(({ low }) => low)],
						high: [total, ...remains.map(({ high }) => high)],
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
function getNumbers({ destroyed }: Progress): number[] {
	return Array.from({ length: destroyed.length + 1 }, (_, index) => index);
}

function describe(activations: number): string {
	return activations
		? `After ${formatCount(activations, "activation")}`
		: "Before attacking";
}
