import { describeEffect } from "@/battle/describe";
import {
	ATTACK_MODIFIERS,
	COMMON_MODIFIERS,
	DEFENCE_MODIFIERS,
} from "@/battle/modifiers";
import type { BattleAbility, BattleUnit } from "@/battle/types";
import { getModifiers, hasEffect, toggleModifier } from "@/battle/unit";
import { AddButton } from "@/components/ui/add-button";
import { Toggle } from "@/components/ui/toggle";
import type { Effect } from "@/simulation/effects";
import { ModifierMenu } from "./modifier-menu";

interface ModifiersProps {
	unit: BattleUnit;
	side: BattleAbility["side"];
	onChange: (unit: BattleUnit) => void;
}

/** Changes all weapons of the attacker, or every attack against the defender. */
export function Modifiers({ unit, side, onChange }: ModifiersProps) {
	const active = getModifiers(unit, side);
	const common = COMMON_MODIFIERS[side];
	const toggle = (effect: Effect) =>
		onChange(toggleModifier(unit, side, effect));

	return (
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
				groups={side === "attack" ? ATTACK_MODIFIERS : DEFENCE_MODIFIERS}
				active={active}
				onToggle={toggle}
				withAbilities={side === "attack"}
			>
				<AddButton>More</AddButton>
			</ModifierMenu>
		</div>
	);
}
