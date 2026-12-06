import { describeEffect } from "@/battle/describe";
import type { BattleAbility, BattleUnit } from "@/battle/types";
import { replaceItem } from "@/battle/unit";
import { Switch } from "@/components/ui/switch";

interface AbilitiesProps {
	unit: BattleUnit;
	abilities: BattleAbility[];
	onChange: (unit: BattleUnit) => void;
}

/** Abilities from the datasheets of a unit. */
export function Abilities({ unit, abilities, onChange }: AbilitiesProps) {
	return (
		<div className="space-y-2">
			{abilities.map((ability) => (
				<Switch
					key={ability.id}
					checked={ability.active}
					onChange={(active) =>
						onChange({
							...unit,
							abilities: replaceItem(unit.abilities, { ...ability, active }),
						})
					}
				>
					{ability.name}
					<span className="block text-muted-foreground">
						{[...new Set(ability.effects.map(describeEffect))].join(", ")}
					</span>
				</Switch>
			))}
		</div>
	);
}
