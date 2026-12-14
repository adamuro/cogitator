import { describeEffects } from "@/battle/describe";
import {
	groupAlternatives,
	type Switchable,
	switchRule,
	type UnitRule,
} from "@/battle/detachments";
import type { BattleUnit } from "@/battle/types";
import { Switch } from "@/components/ui/switch";
import { Toggle } from "@/components/ui/toggle";

interface RulesProps<Source extends Switchable> {
	unit: BattleUnit;
	/** Those that change this side of the fight. */
	rules: UnitRule<Source>[];
	/** Gets the detachment or the enhancement that a rule comes from, once the player switches it. */
	onChange: (source: Source) => void;
}

/** The rules of detachments or enhancements, each with a switch, or with a chip for each of its alternatives. */
export function Rules<Source extends Switchable>({
	unit,
	rules,
	onChange,
}: RulesProps<Source>) {
	const toggle = ({ source, index, active }: UnitRule<Source>) =>
		onChange(switchRule(source, index, !active));

	return (
		<div className="space-y-2">
			{groupAlternatives(rules).map((group, index) => {
				const [rule, ...others] = group;
				if (!rule) return null;

				const key = `${index}-${rule.ability.name}`;
				const holders = nameHolders(unit, rule);
				if (others.length === 0) {
					return (
						<Switch
							key={key}
							checked={rule.active}
							onChange={() => toggle(rule)}
						>
							{rule.ability.name}
							<span className="block text-muted-foreground">
								{describeEffects(rule.ability.effects)}
								{holders}
							</span>
						</Switch>
					);
				}

				const isShared = others.every(
					(other) => nameHolders(unit, other) === holders,
				);
				return (
					<fieldset key={key} className="text-sm leading-snug">
						<legend>
							{rule.ability.name}
							{isShared && (
								<span className="text-muted-foreground">{holders}</span>
							)}
						</legend>
						<div className="mt-1.5 flex flex-wrap gap-1.5">
							{group.map((alternative) => (
								<Toggle
									key={alternative.index}
									pressed={alternative.active}
									onClick={() => toggle(alternative)}
								>
									{describeEffects(alternative.ability.effects)}
									{!isShared && nameHolders(unit, alternative)}
								</Toggle>
							))}
						</div>
					</fieldset>
				);
			})}
		</div>
	);
}

/** Names the parts of the unit that have a rule, if not all of them do. */
function nameHolders(
	unit: BattleUnit,
	{ ability, parts }: UnitRule<Switchable>,
): string {
	return !ability.leading && parts.length < unit.parts.length
		? ` · ${parts.map(({ name }) => name).join(", ")}`
		: "";
}
