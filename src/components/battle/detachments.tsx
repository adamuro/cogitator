"use client";

import { Check, Flag } from "lucide-react";
import { useState } from "react";
import { describeEffects } from "@/battle/describe";
import { getRuleSwitches, switchRule } from "@/battle/detachments";
import { getDetachments } from "@/battle/stratagems";
import type { BattleDetachment, BattleUnit } from "@/battle/types";
import { replaceItem } from "@/battle/unit";
import type { Ability } from "@/catalogue/types";
import { Button } from "@/components/ui/button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@/components/ui/command";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { useDatasheets, useDetachments } from "@/hooks/catalogue";
import { cn } from "@/lib/utils";
import type { AttackType } from "@/simulation/types";
import { PanelSection } from "./panel-section";

interface DetachmentMenuProps {
	unit: BattleUnit;
	/** Those that the army of the unit is organised in. */
	chosen: BattleDetachment[];
	onChange: (chosen: BattleDetachment[]) => void;
}

/** Chooses the detachments of the unit's army, which can be several. The menu stays open to choose more. */
export function DetachmentMenu({
	unit,
	chosen,
	onChange,
}: DetachmentMenuProps) {
	const detachments = getDetachments(unit, useDatasheets(), useDetachments());
	const [isOpen, setIsOpen] = useState(false);
	if (detachments.length === 0) return null;

	const armies = [...new Set(detachments.map(({ army }) => army))];
	const toggle = (id: string) => {
		const detachment = detachments.find((other) => other.id === id);
		if (!detachment) return;
		onChange(
			chosen.some((other) => other.id === id)
				? chosen.filter((other) => other.id !== id)
				: [...chosen, detachment],
		);
	};

	return (
		// A line of its own, like the stratagem's, rather than next to the button that attaches characters.
		<div className="flex items-center">
			<Popover open={isOpen} onOpenChange={setIsOpen}>
				<PopoverTrigger asChild>
					<Button
						variant="ghost"
						size="sm"
						className={cn(
							"-ml-2.5 min-w-0 shrink",
							chosen.length === 0 && "text-muted-foreground",
						)}
					>
						<Flag />
						<span className="truncate">
							{chosen.map(({ name }) => name).join(", ") ||
								"Choose a detachment"}
						</span>
					</Button>
				</PopoverTrigger>
				<PopoverContent
					align="start"
					collisionPadding={16}
					onOpenAutoFocus={(event) => {
						// The keyboard of a phone would hide the options.
						if (matchMedia("(pointer: coarse)").matches) event.preventDefault();
					}}
					className="flex max-h-(--radix-popover-content-available-height) w-80 max-w-[calc(100vw-2rem)] flex-col p-0"
				>
					<Command>
						<CommandInput
							placeholder="Search detachments"
							className="text-base"
						/>
						<CommandList className="max-h-104">
							<CommandEmpty>Nothing found.</CommandEmpty>
							{armies.map((army) => (
								<CommandGroup
									key={army}
									heading={armies.length > 1 ? army : undefined}
								>
									{detachments
										.filter((detachment) => detachment.army === army)
										.map(({ id, name }) => {
											const isSelected = chosen.some(
												(other) => other.id === id,
											);
											return (
												<CommandItem
													key={id}
													value={`${name} ${id}`}
													onSelect={() => toggle(id)}
												>
													{name}
													{isSelected && <Check className="ml-auto" />}
													{isSelected && (
														<span className="sr-only">(selected)</span>
													)}
												</CommandItem>
											);
										})}
								</CommandGroup>
							))}
						</CommandList>
					</Command>
				</PopoverContent>
			</Popover>
		</div>
	);
}

interface DetachmentRulesProps {
	unit: BattleUnit;
	side: Ability["side"];
	attackType: AttackType;
	detachments: BattleDetachment[];
	onChange: (detachments: BattleDetachment[]) => void;
}

/**
 * The rules of the army's detachments that change this side of the fight, which work for the unit because of
 * its keywords. Those that depend on what happens in the game start switched off.
 */
export function DetachmentRules({
	unit,
	side,
	attackType,
	detachments,
	onChange,
}: DetachmentRulesProps) {
	const rules = getRuleSwitches(unit, detachments, side, attackType);
	if (rules.length === 0) return null;

	return (
		<PanelSection title="Detachment rules">
			<div className="space-y-2">
				{rules.map(({ detachment, index, ability, parts, active }) => {
					// A rule that only some of the parts have says which.
					const holders =
						!ability.leading &&
						(ability.single || parts.length < unit.parts.length) &&
						unit.parts.length > 1
							? parts.map(({ name }) => name).join(", ")
							: null;
					return (
						<Switch
							key={`${detachment.id}-${index}`}
							checked={active}
							onChange={(on) =>
								onChange(
									replaceItem(detachments, switchRule(detachment, index, on)),
								)
							}
						>
							{ability.name}
							<span className="block text-muted-foreground">
								{describeEffects(ability.effects)}
								{holders && ` · ${holders}`}
							</span>
						</Switch>
					);
				})}
			</div>
		</PanelSection>
	);
}
