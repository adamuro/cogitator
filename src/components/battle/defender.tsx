import type { BattleDetachment, BattleUnit } from "@/battle/types";
import { getDatasheetAbilities } from "@/battle/unit";
import { getWargearChoices, getWargearName } from "@/battle/wargear";
import type { AttackType, Situation } from "@/simulation/types";
import { Abilities } from "./abilities";
import { ArmyRules } from "./army-rules";
import { DetachmentRules } from "./detachments";
import { EnhancementRules } from "./enhancements";
import { Models } from "./models";
import { Modifiers } from "./modifiers";
import { PanelSection } from "./panel-section";
import { SituationToggles } from "./situation-toggles";
import { Wargear } from "./wargear";

interface DefenderProps {
	unit: BattleUnit;
	attackType: AttackType;
	situation: Situation;
	/** Those that the army of the unit is organised in. */
	detachments: BattleDetachment[];
	onChange: (unit: BattleUnit) => void;
	onChangeSituation: (situation: Situation) => void;
	onChangeDetachments: (detachments: BattleDetachment[]) => void;
}

export function Defender({
	unit,
	attackType,
	situation,
	detachments,
	onChange,
	onChangeSituation,
	onChangeDetachments,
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
			<ArmyRules
				unit={unit}
				side="defence"
				attackType={attackType}
				detachments={detachments}
				onChange={onChange}
			/>
			<EnhancementRules
				unit={unit}
				side="defence"
				attackType={attackType}
				detachments={detachments}
				onChange={onChange}
			/>
			<DetachmentRules
				unit={unit}
				side="defence"
				attackType={attackType}
				detachments={detachments}
				onChange={onChangeDetachments}
			/>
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
