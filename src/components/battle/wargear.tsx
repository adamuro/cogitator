import { describeEffect } from "@/battle/describe";
import type { BattleUnit, BattleWargear } from "@/battle/types";
import { setWargearCount } from "@/battle/unit";
import { getMaxWargearCount, getWargearCounts } from "@/battle/wargear";
import { CountInput } from "@/components/ui/count-input";

interface WargearProps {
	unit: BattleUnit;
	wargear: BattleWargear[];
	/** Says whose each wargear is, if that isn't clear from where it's shown. */
	getName?: (wargear: BattleWargear) => string;
	onChange: (unit: BattleUnit) => void;
}

/** Wargear such as drones, with how much of each the models carry. */
export function Wargear({
	unit,
	wargear,
	getName = ({ name }) => name,
	onChange,
}: WargearProps) {
	const counts = getWargearCounts(unit);

	return (
		<ul className="space-y-2">
			{wargear.map((item) => {
				const name = getName(item);
				const effects = item.abilities.flatMap(({ effects }) => effects);
				return (
					<li
						key={item.id}
						className="flex items-start justify-between gap-3 text-sm leading-snug"
					>
						<span>
							{name}
							{effects.length > 0 && (
								<span className="block text-muted-foreground">
									{[...new Set(effects.map(describeEffect))].join(", ")}
								</span>
							)}
						</span>
						<CountInput
							label={name}
							value={counts.get(item.id) ?? 0}
							max={getMaxWargearCount(unit, item)}
							onChange={(count) => onChange(setWargearCount(unit, item, count))}
						/>
					</li>
				);
			})}
		</ul>
	);
}
