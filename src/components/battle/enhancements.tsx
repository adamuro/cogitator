"use client";

import { Check, Gem, X } from "lucide-react";
import { useRef, useState } from "react";
import { describeAbilities } from "@/battle/describe";
import { isSwitchable } from "@/battle/detachments";
import {
	type EnhancementOption,
	getEnhancementOptions,
	getEnhancementRules,
	isChosen,
	setEnhancement,
} from "@/battle/enhancements";
import type { BattleDetachment, BattleUnit } from "@/battle/types";
import type { Ability } from "@/catalogue/types";
import { Button } from "@/components/ui/button";
import {
	Command,
	CommandGroup,
	CommandItem,
	CommandList,
} from "@/components/ui/command";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { AttackType } from "@/simulation/types";
import { PanelSection } from "./panel-section";
import { Rules } from "./rules";

interface EnhancementMenuProps {
	unit: BattleUnit;
	/** Those that the army of the unit is organised in, whose enhancements it can have. */
	detachments: BattleDetachment[];
	onChange: (unit: BattleUnit) => void;
}

/** Gives the unit one of the enhancements of its army's detachments, which is all that a unit can have. */
export function EnhancementMenu({
	unit,
	detachments,
	onChange,
}: EnhancementMenuProps) {
	const [isOpen, setIsOpen] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	const list = useRef<HTMLDivElement>(null);
	const options = getEnhancementOptions(unit, detachments);
	if (options.length === 0) return null;

	const { enhancement } = unit;
	const isUpgrade = options.every((option) => option.enhancement.upgrade);
	// By the character that would have them if there are several, and otherwise by the detachment.
	const isForSeveral = new Set(options.map(({ bearer }) => bearer)).size > 1;
	const getSource = ({ bearer, detachment }: EnhancementOption) =>
		isForSeveral ? bearer : detachment;
	const sources = (isForSeveral ? unit.parts : detachments).filter((source) =>
		options.some((option) => getSource(option) === source),
	);

	return (
		<div className="flex items-center gap-0.5">
			<Popover open={isOpen} onOpenChange={setIsOpen}>
				<PopoverTrigger asChild>
					<Button
						ref={trigger}
						variant="ghost"
						size="sm"
						className={cn(
							"-ml-2.5 min-w-0 shrink",
							!enhancement && "text-muted-foreground",
						)}
					>
						<Gem />
						<span className="truncate">
							{enhancement?.name ??
								(isUpgrade ? "Add an upgrade" : "Add an enhancement")}
						</span>
						{enhancement && (
							<span className="text-xs text-muted-foreground tabular-nums">
								{enhancement.cost} pts
							</span>
						)}
					</Button>
				</PopoverTrigger>
				<PopoverContent
					align="start"
					collisionPadding={16}
					onOpenAutoFocus={(event) => {
						event.preventDefault();
						list.current?.focus();
					}}
					className="flex max-h-(--radix-popover-content-available-height) w-80 max-w-[calc(100vw-2rem)] flex-col p-0"
				>
					<Command ref={list} className="outline-none">
						<CommandList className="max-h-104">
							{sources.map((source) => (
								<CommandGroup
									key={source.id}
									heading={sources.length > 1 ? source.name : undefined}
								>
									{options
										.filter((option) => getSource(option) === source)
										.map((option) => (
											<EnhancementItem
												key={`${option.enhancement.id}-${option.bearer.id}`}
												option={option}
												isSelected={isChosen(unit, option)}
												onSelect={() => {
													onChange(
														setEnhancement(
															unit,
															isChosen(unit, option) ? null : option,
														),
													);
													setIsOpen(false);
												}}
											/>
										))}
								</CommandGroup>
							))}
						</CommandList>
					</Command>
				</PopoverContent>
			</Popover>
			{enhancement && (
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={`Remove ${enhancement.name}`}
					onClick={() => {
						onChange(setEnhancement(unit, null));
						// This button disappears, so the one that opens the menu takes the focus.
						trigger.current?.focus();
					}}
					className="text-muted-foreground"
				>
					<X />
				</Button>
			)}
		</div>
	);
}

interface EnhancementItemProps {
	option: EnhancementOption;
	isSelected: boolean;
	onSelect: () => void;
}

/** An enhancement, with its price and what it does. */
function EnhancementItem({
	option: { enhancement, bearer },
	isSelected,
	onSelect,
}: EnhancementItemProps) {
	return (
		<CommandItem
			value={`${enhancement.id} ${bearer.id}`}
			onSelect={onSelect}
			className="items-start"
		>
			<span className="min-w-0 flex-1">
				{enhancement.name}
				<span className="ml-1.5 text-xs text-muted-foreground tabular-nums">
					{enhancement.cost} pts
				</span>
				<span className="block text-muted-foreground">
					{[
						describeAbilities(enhancement.abilities),
						enhancement.unlimited && "Every choice of the army rule",
					]
						.filter(Boolean)
						.join(", ")}
				</span>
			</span>
			{isSelected && <Check className="mt-0.5" />}
			{isSelected && <span className="sr-only">(selected)</span>}
		</CommandItem>
	);
}

interface EnhancementRulesProps {
	unit: BattleUnit;
	side: Ability["side"];
	attackType: AttackType;
	detachments: BattleDetachment[];
	onChange: (unit: BattleUnit) => void;
}

/** What the enhancement of the unit does on this side of the fight. */
export function EnhancementRules({
	unit,
	side,
	attackType,
	detachments,
	onChange,
}: EnhancementRulesProps) {
	const { enhancement } = unit;
	const rules = getEnhancementRules(unit, detachments).filter((rule) =>
		isSwitchable(rule, side, attackType),
	);
	if (!enhancement || rules.length === 0) return null;

	return (
		<PanelSection title={enhancement.upgrade ? "Upgrade" : "Enhancement"}>
			<Rules
				unit={unit}
				rules={rules}
				attackType={attackType}
				onChange={(changed) => onChange({ ...unit, enhancement: changed })}
			/>
		</PanelSection>
	);
}
