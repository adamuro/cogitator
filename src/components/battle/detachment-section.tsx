"use client";

import { describeEffect } from "@/battle/describe";
import { getSideRules, hasNewSwitches } from "@/battle/rules";
import { getDetachments, getUnitStratagems, isUsed } from "@/battle/stratagems";
import type {
	BattleDetachment,
	BattleStratagem,
	BattleUnit,
	Side,
} from "@/battle/types";
import { listUncountedRules } from "@/battle/uncounted";
import { getSubstitute } from "@/battle/unit";
import {
	useDatasheets,
	useDetachments,
	useStratagems,
} from "@/hooks/catalogue";
import type { AttackType } from "@/simulation/types";
import { DetachmentMenu } from "./detachments";
import { DiceMenu } from "./dice-menu";
import { EnhancementMenu } from "./enhancements";
import { PanelSection, useSections } from "./panel-section";
import { StratagemMenu } from "./stratagems";

interface DetachmentSectionProps {
	side: Side;
	unit: BattleUnit;
	/** Missing for a defender that's attacked in both ways. */
	attackType?: AttackType;
	/** The stratagem that the unit is targeted with. */
	stratagem: BattleStratagem | null;
	/** Those that other units are targeted with in the same phase, with the names of the units, by their ids. */
	taken?: ReadonlyMap<string, string>;
	/** Those that the army of the unit is organised in. */
	detachments: BattleDetachment[];
	/** Whether other units attack the same target. */
	hasOthers?: boolean;
	onChange: (unit: BattleUnit) => void;
	onChangeStratagem: (stratagem: BattleStratagem | null) => void;
	onChangeDetachments: (detachments: BattleDetachment[]) => void;
}

/** What the army chooses for the unit: its detachments, and an enhancement, a stratagem and dice. */
export function DetachmentSection({
	side,
	unit,
	attackType,
	stratagem,
	taken,
	detachments,
	hasOthers,
	onChange,
	onChangeStratagem,
	onChangeDetachments,
}: DetachmentSectionProps) {
	const sections = useSections();
	const datasheets = useDatasheets();
	const usable = getDetachments(unit, datasheets, useDetachments());
	const stratagems = getUnitStratagems(unit, datasheets, useStratagems());
	// Custom units have no army, but every unit can use core stratagems.
	const hasDetachments = usable.length > 0;
	if (!hasDetachments && stratagems.length === 0) return null;

	const abilitySide = side === "attacker" ? "attack" : "defence";
	const substitute = getSubstitute(unit, abilitySide);
	const active = [
		...detachments.map(({ name }) => name),
		unit.enhancement?.name,
		isUsed(stratagem, side, attackType) ? stratagem.name : undefined,
		substitute && describeEffect(substitute),
	].filter((name) => name !== undefined);
	/** Some rules only work once the player switches them on, so they're shown as soon as the unit has them. */
	const showNewRules = (
		changed: BattleUnit,
		changedDetachments: BattleDetachment[],
	) => {
		const before = getSideRules(unit, detachments, abilitySide, attackType);
		const after = getSideRules(
			changed,
			changedDetachments,
			abilitySide,
			attackType,
		);
		if (hasNewSwitches(before, after)) sections.setOpen("rules", true);
	};

	return (
		<PanelSection
			id="detachment"
			title={hasDetachments ? "Detachment" : "Stratagem"}
			active={active}
			uncounted={listUncountedRules(unit, detachments, datasheets, {
				side: abilitySide,
				attackType,
				hasOthers,
			})}
		>
			<div className="-mb-1 space-y-1">
				<DetachmentMenu
					unit={unit}
					chosen={detachments}
					onChange={(chosen) => {
						onChangeDetachments(chosen);
						showNewRules(unit, chosen);
					}}
				/>
				<EnhancementMenu
					unit={unit}
					detachments={detachments}
					onChange={(changed) => {
						onChange(changed);
						showNewRules(changed, detachments);
					}}
				/>
				<StratagemMenu
					side={side}
					unit={unit}
					attackType={attackType}
					used={stratagem}
					taken={taken}
					chosen={detachments}
					onChange={onChangeStratagem}
				/>
				<DiceMenu
					side={side}
					unit={unit}
					attackType={attackType}
					detachments={detachments}
					onChange={onChange}
				/>
			</div>
		</PanelSection>
	);
}
