import { describeEffect } from "@/battle/describe";
import {
	ATTACK_MODIFIERS,
	COMMON_MODIFIERS,
	DEFENCE_MODIFIERS,
} from "@/battle/modifiers";
import type {
	BattleAbility,
	BattleDetachment,
	BattleUnit,
} from "@/battle/types";
import {
	getDice,
	getModifiers,
	hasEffect,
	toggleModifier,
} from "@/battle/unit";
import { AddButton } from "@/components/ui/add-button";
import { Toggle } from "@/components/ui/toggle";
import { useDatasheets } from "@/hooks/catalogue";
import { type Effect, isSubstitute } from "@/simulation/effects";
import { ModifierMenu } from "./modifier-menu";
import { PanelSection } from "./panel-section";

interface ModifiersProps {
	unit: BattleUnit;
	side: BattleAbility["side"];
	/** The detachments of the army, which can be another one than the unit's own. */
	detachments: BattleDetachment[];
	onChange: (unit: BattleUnit) => void;
}

/**
 * Changes all weapons of the attacker, or every attack against the defender. Units whose army keeps dice to
 * use instead of rolling choose them with their own menu, so they're left out here.
 */
export function Modifiers({
	unit,
	side,
	detachments,
	onChange,
}: ModifiersProps) {
	const isShown = getDice(unit, useDatasheets(), detachments)
		? (effect: Effect) => !isSubstitute(effect)
		: () => true;
	const active = getModifiers(unit, side).filter(isShown);
	const common = COMMON_MODIFIERS[side];
	const groups = (side === "attack" ? ATTACK_MODIFIERS : DEFENCE_MODIFIERS).map(
		(group) => ({ ...group, effects: group.effects.filter(isShown) }),
	);
	const toggle = (effect: Effect) =>
		onChange(toggleModifier(unit, side, effect));

	return (
		<PanelSection
			id="modifiers"
			title="General modifiers"
			active={active.map(describeEffect)}
		>
			<div className="flex flex-wrap gap-1.5">
				{[
					...common,
					...active.filter((effect) => !hasEffect(common, effect)),
				].map((effect) => (
					<Toggle
						key={describeEffect(effect)}
						pressed={hasEffect(active, effect)}
						onClick={() => toggle(effect)}
					>
						{describeEffect(effect)}
					</Toggle>
				))}
				<ModifierMenu
					groups={groups}
					active={active}
					onToggle={toggle}
					withAbilities={side === "attack"}
				>
					<AddButton>More</AddButton>
				</ModifierMenu>
			</div>
		</PanelSection>
	);
}
