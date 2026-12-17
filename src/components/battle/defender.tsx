import type { TargetSituation } from "@/battle/attackers";
import type {
	BattleDetachment,
	BattleStratagem,
	BattleUnit,
} from "@/battle/types";
import type { AttackType, Situation } from "@/simulation/types";
import { Abilities } from "./abilities";
import { DetachmentSection } from "./detachment-section";
import { Models } from "./models";
import { Modifiers } from "./modifiers";
import { ArmyRules } from "./rules";
import { SituationToggles } from "./situation-toggles";
import { Wargear } from "./wargear";

interface DefenderProps {
	unit: BattleUnit;
	/** Missing if units attack it in both ways. */
	attackType?: AttackType;
	/** What the player chose. */
	situation: Situation;
	/** What the player can say about the unit, and what's true of it in the attacks. */
	target: TargetSituation;
	/** The stratagem that the unit is targeted with. */
	stratagem: BattleStratagem | null;
	/** Those that the army of the unit is organised in. */
	detachments: BattleDetachment[];
	onChange: (unit: BattleUnit) => void;
	onChangeSituation: (situation: Situation) => void;
	onChangeStratagem: (stratagem: BattleStratagem | null) => void;
	onChangeDetachments: (detachments: BattleDetachment[]) => void;
}

/** What can be changed about the defending unit, in sections. */
export function Defender({
	unit,
	attackType,
	situation,
	target,
	stratagem,
	detachments,
	onChange,
	onChangeSituation,
	onChangeStratagem,
	onChangeDetachments,
}: DefenderProps) {
	const shared = { unit, attackType, onChange };

	return (
		<>
			<DetachmentSection
				{...shared}
				side="defender"
				stratagem={stratagem}
				detachments={detachments}
				onChangeStratagem={onChangeStratagem}
				onChangeDetachments={onChangeDetachments}
			/>
			<Models unit={unit} onChange={onChange} />
			<Wargear {...shared} side="defence" />
			<Abilities {...shared} side="defence" />
			<ArmyRules
				{...shared}
				side="defence"
				detachments={detachments}
				onChangeDetachments={onChangeDetachments}
			/>
			<Modifiers
				unit={unit}
				side="defence"
				detachments={detachments}
				onChange={onChange}
			/>
			<SituationToggles
				{...target}
				situation={situation}
				onChange={onChangeSituation}
			/>
		</>
	);
}
