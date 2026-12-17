import type { ReactNode } from "react";
import { setArmyRule } from "@/battle/army-rules";
import {
	groupAlternatives,
	type Switchable,
	switchRule,
	type UnitRule,
} from "@/battle/detachments";
import { describeRule, getSideRules, listActiveRules } from "@/battle/rules";
import type { BattleDetachment, BattleUnit } from "@/battle/types";
import { replaceItem } from "@/battle/unit";
import type { Ability } from "@/catalogue/types";
import { Switch } from "@/components/ui/switch";
import { Toggle } from "@/components/ui/toggle";
import type { AttackType } from "@/simulation/types";
import { PanelSection } from "./panel-section";

interface ArmyRulesProps {
	unit: BattleUnit;
	side: Ability["side"];
	/** Missing for a defender that's attacked in both ways. */
	attackType?: AttackType;
	detachments: BattleDetachment[];
	onChange: (unit: BattleUnit) => void;
	onChangeDetachments: (detachments: BattleDetachment[]) => void;
}

/**
 * The rules that the unit has from its army, such as orders or Dark Pacts, from its enhancement and from the
 * detachments of its army, as far as they change this side of the fight. Those that depend on what happens in the game
 * start switched off.
 */
export function ArmyRules({
	unit,
	side,
	attackType,
	detachments,
	onChange,
	onChangeDetachments,
}: ArmyRulesProps) {
	const rules = getSideRules(unit, detachments, side, attackType);
	if (!Object.values(rules).some(({ length }) => length > 0)) return null;

	const shared = { unit, attackType };
	return (
		<PanelSection
			id="rules"
			title="Army rules"
			active={listActiveRules(rules, attackType)}
		>
			<div className="space-y-4">
				{rules.army.length > 0 && (
					<Rules
						{...shared}
						rules={rules.army}
						onChange={(rule) => onChange(setArmyRule(unit, rule))}
					/>
				)}
				{rules.enhancement.length > 0 && (
					<RuleGroup
						title={unit.enhancement?.upgrade ? "Upgrade" : "Enhancement"}
					>
						<Rules
							{...shared}
							rules={rules.enhancement}
							onChange={(enhancement) => onChange({ ...unit, enhancement })}
						/>
					</RuleGroup>
				)}
				{rules.detachments.length > 0 && (
					<RuleGroup title="Detachment">
						<Rules
							{...shared}
							rules={rules.detachments}
							onChange={(detachment) =>
								onChangeDetachments(replaceItem(detachments, detachment))
							}
						/>
					</RuleGroup>
				)}
			</div>
		</PanelSection>
	);
}

/** Says where rules come from that aren't the army's own. */
function RuleGroup({
	title,
	children,
}: {
	title: string;
	children: ReactNode;
}) {
	return (
		<div className="space-y-2">
			<h4 className="text-sm text-muted-foreground">{title}</h4>
			{children}
		</div>
	);
}

interface RulesProps<Source extends Switchable> {
	unit: BattleUnit;
	/** Those that change this side of the fight. */
	rules: UnitRule<Source>[];
	attackType?: AttackType;
	/** Gets what a rule comes from, such as the detachment, once the player switches it. */
	onChange: (source: Source) => void;
}

/** Rules, each with a switch, or with a chip for each alternative. */
function Rules<Source extends Switchable>({
	unit,
	rules,
	attackType,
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
								{describeRule(rule.ability, attackType)}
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
									{describeRule(alternative.ability, attackType)}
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
