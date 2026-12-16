import type { ColorSlots } from "@/battle/colors";
import { ATTACK_TYPES } from "@/battle/describe";
import {
	addRules,
	getAttackingWeapons,
	getRelevantSituation,
} from "@/battle/simulation";
import { addStratagem, getImplied } from "@/battle/stratagems";
import type {
	BattleDetachment,
	BattleStratagem,
	BattleUnit,
} from "@/battle/types";
import { Choice } from "@/components/ui/toggle";
import type { AttackType, Situation } from "@/simulation/types";
import { Abilities } from "./abilities";
import { DetachmentSection } from "./detachment-section";
import { UnitSize } from "./models";
import { Modifiers } from "./modifiers";
import { ArmyRules } from "./rules";
import { SituationToggles } from "./situation-toggles";
import { Wargear } from "./wargear";
import { Weapons } from "./weapons";

interface AttackerProps {
	unit: BattleUnit;
	/** The unit that it attacks. */
	target: BattleUnit;
	attackType: AttackType;
	situation: Situation;
	/** The stratagem that the unit is targeted with. */
	stratagem: BattleStratagem | null;
	/** Those that the army of the unit is organised in. */
	detachments: BattleDetachment[];
	colors: ColorSlots;
	onChange: (unit: BattleUnit) => void;
	onChangeType: (type: AttackType) => void;
	onChangeSituation: (situation: Situation) => void;
	onChangeStratagem: (stratagem: BattleStratagem | null) => void;
	onChangeDetachments: (detachments: BattleDetachment[]) => void;
}

/** What can be changed about the attacking unit, in sections. */
export function Attacker({
	unit,
	target,
	attackType,
	situation,
	stratagem,
	detachments,
	colors,
	onChange,
	onChangeType,
	onChangeSituation,
	onChangeStratagem,
	onChangeDetachments,
}: AttackerProps) {
	// Stratagems, detachments and enhancements can depend on the situation too, such as being within half range.
	const weapons = getAttackingWeapons(
		addStratagem(
			addRules(unit, detachments),
			stratagem,
			"attacker",
			attackType,
		),
		attackType,
	);
	const shared = { unit, attackType, onChange };

	return (
		<>
			<Choice
				label="Type of attack"
				options={[
					{ value: "ranged", label: ATTACK_TYPES.ranged },
					{ value: "melee", label: ATTACK_TYPES.melee },
				]}
				value={attackType}
				onChange={onChangeType}
			/>
			<DetachmentSection
				{...shared}
				side="attacker"
				stratagem={stratagem}
				detachments={detachments}
				onChangeStratagem={onChangeStratagem}
				onChangeDetachments={onChangeDetachments}
			/>
			<UnitSize unit={unit} onChange={onChange} />
			<Weapons
				unit={unit}
				type={attackType}
				colors={colors}
				onChange={onChange}
			/>
			<Wargear {...shared} side="attack" />
			<Abilities {...shared} side="attack" />
			<ArmyRules
				{...shared}
				side="attack"
				detachments={detachments}
				onChangeDetachments={onChangeDetachments}
			/>
			<Modifiers
				unit={unit}
				side="attack"
				detachments={detachments}
				onChange={onChange}
			/>
			<SituationToggles
				options={getRelevantSituation(weapons, situation, [unit, target])}
				situation={situation}
				implied={getImplied(stratagem, attackType)}
				onChange={onChangeSituation}
			/>
		</>
	);
}
