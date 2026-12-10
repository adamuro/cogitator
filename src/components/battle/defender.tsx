import type { BattleUnit } from "@/battle/types";
import { getDatasheetAbilities } from "@/battle/unit";
import { getWargearChoices, getWargearName } from "@/battle/wargear";
import type { AttackType, Situation } from "@/simulation/types";
import { Abilities } from "./abilities";
import { Models } from "./models";
import { Modifiers } from "./modifiers";
import { PanelSection } from "./panel-section";
import { SituationToggles } from "./situation-toggles";
import { Wargear } from "./wargear";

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
	const wargear = getWargearChoices(unit, "defence", attackType);

	return (
		<>
			<Models unit={unit} onChange={onChange} />
			{wargear.length > 0 && (
				<PanelSection title="Wargear">
					<Wargear
						unit={unit}
						wargear={wargear}
						getName={(item) => getWargearName(unit, item)}
						onChange={onChange}
					/>
				</PanelSection>
			)}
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
