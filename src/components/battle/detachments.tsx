"use client";

import { Check, Flag, X } from "lucide-react";
import { useRef, useState } from "react";
import { toggleDetachment } from "@/battle/detachments";
import { getDetachments } from "@/battle/stratagems";
import type { BattleDetachment, BattleUnit } from "@/battle/types";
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
import { useDatasheets, useDetachments } from "@/hooks/catalogue";
import { isTouchScreen } from "@/lib/touch";
import { cn } from "@/lib/utils";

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
	const trigger = useRef<HTMLButtonElement>(null);
	if (detachments.length === 0) return null;

	const armies = [...new Set(detachments.map(({ army }) => army))];
	const toggle = (id: string) => {
		const detachment = detachments.find((other) => other.id === id);
		if (detachment) onChange(toggleDetachment(chosen, detachment));
	};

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
						if (isTouchScreen()) event.preventDefault();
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
			{chosen.length > 0 && (
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={`Remove ${chosen.map(({ name }) => name).join(", ")}`}
					onClick={() => {
						onChange([]);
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
