import { describeAbility } from "@/battle/describe";
import { listActive } from "@/battle/rules";
import type { BattleAbility, BattleUnit } from "@/battle/types";
import { listUncountedAbilities } from "@/battle/uncounted";
import { getDatasheetAbilities, groupByPart, replaceItem } from "@/battle/unit";
import { Switch } from "@/components/ui/switch";
import { useDatasheets } from "@/hooks/catalogue";
import type { AttackType } from "@/simulation/types";
import { PanelSection } from "./panel-section";

interface AbilitiesProps {
	unit: BattleUnit;
	side: BattleAbility["side"];
	/** Missing for a defender that's attacked in both ways. */
	attackType?: AttackType;
	/** Whether other units attack the same target. */
	hasOthers?: boolean;
	onChange: (unit: BattleUnit) => void;
}

/** Abilities from the datasheets of a unit, under the names of its parts if it has characters. */
export function Abilities({
	unit,
	side,
	attackType,
	hasOthers,
	onChange,
}: AbilitiesProps) {
	const abilities = getDatasheetAbilities(unit, side, attackType);
	const uncounted = listUncountedAbilities(unit, useDatasheets(), {
		side,
		attackType,
		hasOthers,
	});
	const shared = { id: "abilities", title: "Abilities", uncounted } as const;
	if (abilities.length === 0) {
		return uncounted.length > 0 && <PanelSection {...shared} />;
	}

	return (
		<PanelSection
			{...shared}
			active={listActive(
				abilities.map((ability) => ({ ability, active: ability.active })),
				attackType,
			)}
		>
			<div className="space-y-4">
				{groupByPart(unit.parts, abilities)
					.filter(({ items }) => items.length > 0)
					.map(({ part, items }) => (
						<div key={part.id} className="space-y-2">
							{unit.parts.length > 1 && (
								<h4 className="text-sm text-muted-foreground">{part.name}</h4>
							)}
							{items.map((ability) => {
								const description = describeAbility(ability);
								return (
									<Switch
										key={ability.id}
										checked={ability.active}
										onChange={(active) =>
											onChange({
												...unit,
												abilities: replaceItem(unit.abilities, {
													...ability,
													active,
												}),
											})
										}
									>
										{ability.name}
										{/* The name of Stealth already says what it is. */}
										{description !== ability.name && (
											<span className="block text-muted-foreground">
												{description}
											</span>
										)}
									</Switch>
								);
							})}
						</div>
					))}
			</div>
		</PanelSection>
	);
}
