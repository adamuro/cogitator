import { describeEffects } from "@/battle/describe";
import type { BattleAbility, BattleUnit } from "@/battle/types";
import { setWargearCount } from "@/battle/unit";
import {
	getMaxWargearCount,
	getWargearChoices,
	getWargearCounts,
	getWargearName,
} from "@/battle/wargear";
import { CountInput } from "@/components/ui/count-input";
import type { AttackType } from "@/simulation/types";
import { PanelSection } from "./panel-section";

interface WargearProps {
	unit: BattleUnit;
	side: BattleAbility["side"];
	/** Missing for a defender that's attacked in both ways. */
	attackType?: AttackType;
	onChange: (unit: BattleUnit) => void;
}

/** Wargear such as drones, with how much of each the models carry. */
export function Wargear({ unit, side, attackType, onChange }: WargearProps) {
	const wargear = getWargearChoices(unit, side, attackType);
	if (wargear.length === 0) return null;

	const counts = getWargearCounts(unit);
	const items = wargear.map((item) => ({
		item,
		name: getWargearName(unit, item),
		count: counts.get(item.id) ?? 0,
		effects: item.abilities.flatMap(({ effects }) => effects),
	}));

	return (
		<PanelSection
			id="wargear"
			title="Wargear"
			summary={items
				.filter(({ count }) => count > 0)
				.map(({ name, count }) => `${count}× ${name}`)
				.join(", ")}
		>
			<ul className="space-y-2">
				{items.map(({ item, name, count, effects }) => (
					<li
						key={item.id}
						className="flex items-start justify-between gap-3 text-sm leading-snug"
					>
						<span>
							{name}
							{effects.length > 0 && (
								<span className="block text-muted-foreground">
									{describeEffects(effects)}
								</span>
							)}
						</span>
						<CountInput
							label={name}
							value={count}
							max={getMaxWargearCount(unit, item)}
							onChange={(changed) =>
								onChange(setWargearCount(unit, item, changed))
							}
						/>
					</li>
				))}
			</ul>
		</PanelSection>
	);
}
