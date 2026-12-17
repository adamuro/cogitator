"use client";

import {
	Dice1,
	Dice2,
	Dice3,
	Dice4,
	Dice5,
	Dice6,
	Dices,
	X,
} from "lucide-react";
import { Fragment, useRef, useState } from "react";
import { getAttackingWeapons } from "@/battle/simulation";
import type { BattleDetachment, BattleUnit, Side } from "@/battle/types";
import { getDice, getSubstitute, setSubstitute } from "@/battle/unit";
import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { useDatasheets } from "@/hooks/catalogue";
import { cn } from "@/lib/utils";
import { isDice, parseDice } from "@/simulation/dice";
import type { SubstituteEffect, SubstituteType } from "@/simulation/effects";
import type { AttackType } from "@/simulation/types";

const FACES = [Dice1, Dice2, Dice3, Dice4, Dice5, Dice6];

const ROLLS: Record<Side, { type: SubstituteType; name: string }[]> = {
	attacker: [
		{ type: "substituteHit", name: "Hit roll" },
		{ type: "substituteWound", name: "Wound roll" },
		{ type: "substituteDamage", name: "Damage roll" },
	],
	defender: [{ type: "substituteSave", name: "Save roll" }],
};

interface DiceMenuProps {
	side: Side;
	unit: BattleUnit;
	/** Missing for a defender that's attacked in both ways. */
	attackType?: AttackType;
	/** The detachments of the army, which can be another one than the unit's own. */
	detachments: BattleDetachment[];
	onChange: (unit: BattleUnit) => void;
}

/**
 * Uses one of the dice that the army keeps, such as a Miracle dice, for one roll of the unit or one against it.
 * Only units whose army has such dice show it.
 */
export function DiceMenu({
	side,
	unit,
	attackType,
	detachments,
	onChange,
}: DiceMenuProps) {
	const dice = getDice(unit, useDatasheets(), detachments);
	const [isOpen, setIsOpen] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	if (!dice) return null;

	const abilitySide = side === "attacker" ? "attack" : "defence";
	const used = getSubstitute(unit, abilitySide);
	const rolls = ROLLS[side].filter(
		({ type }) =>
			type !== "substituteDamage" || hasDamageRoll(unit, attackType),
	);
	const usedRoll = ROLLS[side].find(({ type }) => type === used?.type);
	const Face = (used && FACES[used.value - 1]) ?? Dices;

	function use(substitute: SubstituteEffect | null) {
		onChange(setSubstitute(unit, abilitySide, substitute));
		setIsOpen(false);
	}

	return (
		<div className="flex items-center gap-0.5">
			<Popover open={isOpen} onOpenChange={setIsOpen}>
				<PopoverTrigger asChild>
					<Button
						ref={trigger}
						variant="ghost"
						size="sm"
						title={dice}
						className={cn(
							"-ml-2.5 min-w-0 shrink",
							!used && "text-muted-foreground",
						)}
					>
						<Face />
						<span className="truncate">
							{used
								? `${usedRoll?.name ?? "Roll"} of ${used.value}`
								: `Use a ${dice}`}
						</span>
					</Button>
				</PopoverTrigger>
				<PopoverContent
					align="start"
					collisionPadding={16}
					aria-label={dice}
					className="w-auto p-2"
				>
					<div className="grid grid-cols-[auto_repeat(6,2rem)] items-center gap-x-0.5 gap-y-1">
						{rolls.map(({ type, name }) => (
							<Fragment key={type}>
								<span className="pr-3 pl-1 text-sm">{name}</span>
								{FACES.map((Face, index) => {
									const value = index + 1;
									const isSelected =
										used?.type === type && used.value === value;
									return (
										<Button
											key={value}
											variant="ghost"
											size="icon-sm"
											aria-label={`${name} of ${value}`}
											aria-pressed={isSelected}
											onClick={() => use(isSelected ? null : { type, value })}
											className={cn(
												"text-muted-foreground",
												isSelected &&
													"bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground",
											)}
										>
											<Face className="size-5" />
										</Button>
									);
								})}
							</Fragment>
						))}
					</div>
				</PopoverContent>
			</Popover>
			{used && (
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={`Don't use the ${dice}`}
					onClick={() => {
						use(null);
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

/** Whether any weapon rolls for its damage, rather than having a fixed number. */
function hasDamageRoll(unit: BattleUnit, attackType?: AttackType): boolean {
	const weapons = attackType ? getAttackingWeapons(unit, attackType) : [];
	return weapons.some(
		({ profile }) =>
			isDice(profile.damage) && parseDice(profile.damage).count > 0,
	);
}
