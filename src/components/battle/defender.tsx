import { isBig, isCloseFight } from "@/battle/engagement";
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
	attackType: AttackType;
	situation: Situation;
	/** What's true of the fight because of the situation and the units. */
	facts: Situation;
	/** The facts that the attacker's stratagem has settled. */
	implied: Partial<Situation>;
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
	facts,
	implied,
	stratagem,
	detachments,
	onChange,
	onChangeSituation,
	onChangeStratagem,
	onChangeDetachments,
}: DefenderProps) {
	const shared = { unit, attackType, onChange };
	// Others can only be engaged with the attacker, whose panel says so.
	const canBeEngaged = unit.parts.some(isBig) && !isCloseFight(facts);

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
				options={
					attackType === "ranged"
						? ["cover", ...(canBeEngaged ? (["targetEngaged"] as const) : [])]
						: []
				}
				situation={situation}
				facts={facts}
				implied={implied}
				onChange={onChangeSituation}
			/>
		</>
	);
}
