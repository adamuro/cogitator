import { SITUATION_HINTS, SITUATIONS } from "@/battle/describe";
import { Toggle } from "@/components/ui/toggle";
import type { Situation } from "@/simulation/types";
import { PanelSection } from "./panel-section";

interface SituationTogglesProps {
	/** The facts that can be changed. */
	options: (keyof Situation)[];
	situation: Situation;
	onChange: (situation: Situation) => void;
}

/** The facts about the fight that change something for the unit. */
export function SituationToggles({
	options,
	situation,
	onChange,
}: SituationTogglesProps) {
	if (options.length === 0) return null;

	return (
		<PanelSection
			id="situation"
			title="Situation"
			active={options
				.filter((option) => situation[option])
				.map((option) => SITUATIONS[option])}
		>
			<div className="flex flex-wrap gap-1.5">
				{options.map((option) => (
					<Toggle
						key={option}
						title={SITUATION_HINTS[option]}
						pressed={situation[option]}
						onClick={() =>
							onChange({ ...situation, [option]: !situation[option] })
						}
					>
						{SITUATIONS[option]}
					</Toggle>
				))}
			</div>
		</PanelSection>
	);
}
