import { getUnitArmyRules, setArmyRule } from "@/battle/army-rules";
import { isSwitchable } from "@/battle/detachments";
import type { BattleDetachment, BattleUnit } from "@/battle/types";
import type { Ability } from "@/catalogue/types";
import type { AttackType } from "@/simulation/types";
import { PanelSection } from "./panel-section";
import { Rules } from "./rules";

interface ArmyRulesProps {
	unit: BattleUnit;
	side: Ability["side"];
	attackType: AttackType;
	detachments: BattleDetachment[];
	onChange: (unit: BattleUnit) => void;
}

/** The rules of the unit's army that change this side of the fight, such as orders or Dark Pacts. */
export function ArmyRules({
	unit,
	side,
	attackType,
	detachments,
	onChange,
}: ArmyRulesProps) {
	const rules = getUnitArmyRules(unit, detachments).filter((rule) =>
		isSwitchable(rule, side, attackType),
	);
	if (rules.length === 0) return null;

	return (
		<PanelSection title="Army rules">
			<Rules
				unit={unit}
				rules={rules}
				attackType={attackType}
				onChange={(rule) => onChange(setArmyRule(unit, rule))}
			/>
		</PanelSection>
	);
}
