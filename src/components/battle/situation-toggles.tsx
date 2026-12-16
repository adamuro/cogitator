import { SITUATION_HINTS, SITUATIONS } from "@/battle/describe";
import { getFacts, toggleFact } from "@/battle/situation";
import { Toggle } from "@/components/ui/toggle";
import type { Situation } from "@/simulation/types";
import { PanelSection } from "./panel-section";

interface SituationTogglesProps {
	/** The facts that can be changed. */
	options: (keyof Situation)[];
	/** What the player chose. */
	situation: Situation;
	/** What's true of the fight because of that. */
	facts: Situation;
	/** The facts that something else has settled, so the player can't change them. */
	implied: Partial<Situation>;
	onChange: (situation: Situation) => void;
}

/** The facts about the fight that change something for the unit. */
export function SituationToggles({
	options,
	situation,
	facts: settled,
	implied,
	onChange,
}: SituationTogglesProps) {
	if (options.length === 0) return null;

	const facts = getFacts(settled);
	return (
		<PanelSection
			id="situation"
			title="Situation"
			active={options
				.filter((option) => facts[option])
				.map((option) => SITUATIONS[option])}
		>
			<div className="flex flex-wrap gap-1.5">
				{options.map((option) => (
					<Toggle
						key={option}
						title={SITUATION_HINTS[option]}
						pressed={facts[option]}
						disabled={option in implied}
						onClick={() => onChange(toggleFact(situation, option))}
					>
						{SITUATIONS[option]}
					</Toggle>
				))}
			</div>
		</PanelSection>
	);
}
