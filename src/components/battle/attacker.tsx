import type { ColorSlots } from "@/battle/colors";
import { ATTACK_TYPES } from "@/battle/describe";
import {
	addRules,
	getAttackingWeapons,
	getRelevantSituation,
} from "@/battle/simulation";
import { addStratagem } from "@/battle/stratagems";
import type {
	BattleAbility,
	BattleDetachment,
	BattlePart,
	BattleStratagem,
	BattleUnit,
	BattleWargear,
	BattleWeapon,
} from "@/battle/types";
import { getDatasheetAbilities, groupByPart } from "@/battle/unit";
import { getWargearChoices } from "@/battle/wargear";
import { Choice } from "@/components/ui/toggle";
import type { AttackType, Situation } from "@/simulation/types";
import { Abilities } from "./abilities";
import { ArmyRules } from "./army-rules";
import { DetachmentRules } from "./detachments";
import { EnhancementRules } from "./enhancements";
import { UnitSize } from "./models";
import { Modifiers } from "./modifiers";
import { PanelSection } from "./panel-section";
import { SituationToggles } from "./situation-toggles";
import { Wargear } from "./wargear";
import { Weapons } from "./weapons";

interface AttackerProps {
	unit: BattleUnit;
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
	onChangeDetachments: (detachments: BattleDetachment[]) => void;
}

export function Attacker({
	unit,
	attackType,
	situation,
	stratagem,
	detachments,
	colors,
	onChange,
	onChangeType,
	onChangeSituation,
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
	const options = getRelevantSituation(weapons, situation);
	const abilities = getDatasheetAbilities(unit, "attack", attackType);
	const weaponGroups = groupByPart(unit.parts, unit.weapons);
	const abilityGroups = groupByPart(unit.parts, abilities);
	const wargearGroups = groupByPart(
		unit.parts,
		getWargearChoices(unit, "attack", attackType),
	);
	// With characters, each part has its own weapons and abilities under its name.
	const isLed = unit.parts.length > 1;
	const parts = weaponGroups.map(({ part, items }, index) => (
		<PartSettings
			key={part.id}
			unit={unit}
			part={isLed ? part : undefined}
			weapons={items}
			abilities={abilityGroups[index]?.items ?? []}
			wargear={wargearGroups[index]?.items ?? []}
			type={attackType}
			colors={colors}
			onChange={onChange}
		/>
	));

	return (
		<>
			<UnitSize unit={unit} onChange={onChange} />
			<div className="space-y-3">
				<Choice
					label="Type of attack"
					options={[
						{ value: "ranged", label: ATTACK_TYPES.ranged },
						{ value: "melee", label: ATTACK_TYPES.melee },
					]}
					value={attackType}
					onChange={onChangeType}
				/>
				{isLed ? <div className="space-y-6">{parts}</div> : parts}
			</div>
			<ArmyRules
				unit={unit}
				side="attack"
				attackType={attackType}
				detachments={detachments}
				onChange={onChange}
			/>
			<EnhancementRules
				unit={unit}
				side="attack"
				attackType={attackType}
				detachments={detachments}
				onChange={onChange}
			/>
			<DetachmentRules
				unit={unit}
				side="attack"
				attackType={attackType}
				detachments={detachments}
				onChange={onChangeDetachments}
			/>
			<PanelSection title="Modifiers for all weapons">
				<Modifiers unit={unit} side="attack" onChange={onChange} />
			</PanelSection>
			{options.length > 0 && (
				<PanelSection title="Situation">
					<SituationToggles
						options={options}
						situation={situation}
						onChange={onChangeSituation}
					/>
				</PanelSection>
			)}
		</>
	);
}

interface PartSettingsProps {
	unit: BattleUnit;
	/** Shown as a heading if the unit has characters. */
	part?: BattlePart;
	weapons: BattleWeapon[];
	abilities: BattleAbility[];
	wargear: BattleWargear[];
	type: AttackType;
	colors: ColorSlots;
	onChange: (unit: BattleUnit) => void;
}

/** The weapons, abilities and wargear of the unit, or of one of its characters. */
function PartSettings({
	unit,
	part,
	weapons,
	abilities,
	wargear,
	type,
	colors,
	onChange,
}: PartSettingsProps) {
	return (
		<section>
			{part && (
				// As big as the names of the weapons under it, and bolder, like the titles of the results.
				<h3 className="-mx-5 border-t bg-muted/60 px-5 py-2 font-semibold">
					{part.name}
				</h3>
			)}
			<div className="space-y-6">
				<Weapons
					unit={unit}
					partId={part?.id ?? unit.parts[0]?.id ?? ""}
					weapons={weapons}
					type={type}
					colors={colors}
					onChange={onChange}
				/>
				{abilities.length > 0 && (
					<PanelSection title="Abilities">
						<Abilities unit={unit} abilities={abilities} onChange={onChange} />
					</PanelSection>
				)}
				{wargear.length > 0 && (
					<PanelSection title="Wargear">
						<Wargear unit={unit} wargear={wargear} onChange={onChange} />
					</PanelSection>
				)}
			</div>
		</section>
	);
}
