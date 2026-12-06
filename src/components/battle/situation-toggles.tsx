import { SITUATIONS, SITUATION_HINTS } from "@/battle/describe";
import { Toggle } from "@/components/ui/toggle";
import type { Situation } from "@/simulation/types";

interface SituationTogglesProps {
	/** The facts that can be changed. */
	options: (keyof Situation)[];
	situation: Situation;
	onChange: (situation: Situation) => void;
}

export function SituationToggles({
	options,
	situation,
	onChange,
}: SituationTogglesProps) {
	return (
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
	);
}
