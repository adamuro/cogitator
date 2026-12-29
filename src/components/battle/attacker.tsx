import type { ColorSlots } from "@/battle/colors";
import { ATTACK_TYPES } from "@/battle/describe";
import { holsterSidearms, isCloseFight } from "@/battle/engagement";
import {
	addRules,
	armUnit,
	getAttackingWeapons,
	getRelevantSituation,
	getUsableProfiles,
} from "@/battle/simulation";
import { addStratagem } from "@/battle/stratagems";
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
	/** What's true of the fight because of the situation and the units. */
	facts: Situation;
	/** The facts that the stratagem of the unit has settled. */
	implied: Partial<Situation>;
	/** The stratagem that the unit is targeted with. */
	stratagem: BattleStratagem | null;
	/** Those that other attackers are targeted with in the same phase, with their names, by the ids of the stratagems. */
	taken: ReadonlyMap<string, string>;
	/** Those that the army of the unit is organised in. */
	detachments: BattleDetachment[];
	/** Whether other units attack the same target. */
	hasOthers: boolean;
	/** The colours of the weapons in the charts. Missing while the charts are about several attackers. */
	colors?: ColorSlots;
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
	facts,
	implied,
	stratagem,
	taken,
	detachments,
	hasOthers,
	colors,
	onChange,
	onChangeType,
	onChangeSituation,
	onChangeStratagem,
	onChangeDetachments,
}: AttackerProps) {
	const armed = armUnit(unit, attackType, facts);
	// Stratagems, detachments and enhancements can depend on the situation too, such as being within half range.
	const ready = addStratagem(
		addRules(armed, detachments),
		stratagem,
		"attacker",
		attackType,
	);
	const weapons = getAttackingWeapons(ready, attackType, facts);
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
				taken={taken}
				detachments={detachments}
				hasOthers={hasOthers}
				onChangeStratagem={onChangeStratagem}
				onChangeDetachments={onChangeDetachments}
			/>
			<UnitSize unit={unit} onChange={onChange} />
			<Weapons
				unit={armed}
				type={attackType}
				colors={colors}
				getUsable={(weapon) => getUsableProfiles(ready, weapon, facts)}
				onChange={(changed) =>
					onChange(
						armed === unit ? changed : holsterSidearms(unit, armed, changed),
					)
				}
			/>
			<Wargear {...shared} side="attack" />
			<Abilities {...shared} side="attack" hasOthers={hasOthers} />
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
				options={getRelevantSituation(weapons, facts, [unit, target])}
				situation={situation}
				facts={facts}
				implied={{
					...implied,
					...(isCloseFight(facts) && { halfRange: true }),
				}}
				onChange={onChangeSituation}
			/>
		</>
	);
}
