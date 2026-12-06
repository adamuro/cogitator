import type { BattleUnit } from "@/battle/types";
import { getDatasheetAbilities } from "@/battle/unit";
import type { AttackType, Situation } from "@/simulation/types";
import { Abilities } from "./abilities";
import { Models } from "./models";
import { Modifiers } from "./modifiers";
import { PanelSection } from "./panel-section";
import { SituationToggles } from "./situation-toggles";

interface DefenderProps {
	unit: BattleUnit;
	attackType: AttackType;
	situation: Situation;
	onChange: (unit: BattleUnit) => void;
	onChangeSituation: (situation: Situation) => void;
}

export function Defender({
	unit,
	attackType,
	situation,
	onChange,
	onChangeSituation,
}: DefenderProps) {
	const abilities = getDatasheetAbilities(unit, "defence", attackType);

	return (
		<>
			<Models unit={unit} onChange={onChange} />
			{abilities.length > 0 && (
				<PanelSection title="Abilities">
					<Abilities unit={unit} abilities={abilities} onChange={onChange} />
				</PanelSection>
			)}
			<PanelSection title="Modifiers against all attacks">
				<Modifiers unit={unit} side="defence" onChange={onChange} />
			</PanelSection>
			{attackType === "ranged" && (
				<PanelSection title="Situation">
					<SituationToggles
						options={["cover"]}
						situation={situation}
						onChange={onChangeSituation}
					/>
				</PanelSection>
			)}
		</>
	);
}
