"use client";

import { Check, ChevronLeft, X, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { describeEffects } from "@/battle/describe";
import {
	getDetachments,
	getStratagemOptions,
	getUnitStratagems,
	isUsed,
} from "@/battle/stratagems";
import type {
	BattleDetachment,
	BattleStratagem,
	BattleUnit,
	Side,
} from "@/battle/types";
import type { Detachment } from "@/catalogue/types";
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
import {
	useDatasheets,
	useDetachments,
	useStratagems,
} from "@/hooks/catalogue";
import { cn } from "@/lib/utils";
import type { AttackType } from "@/simulation/types";

interface StratagemMenuProps {
	side: Side;
	unit: BattleUnit;
	attackType: AttackType;
	/** The stratagem that the side uses, which may be for the other type of attack. */
	used: BattleStratagem | null;
	/** The detachments of the army, whose stratagems it can use. Without any, it can use those of every one. */
	chosen: BattleDetachment[];
	onChange: (used: BattleStratagem | null) => void;
}

/**
 * Chooses the stratagem that the unit is targeted with, after the detachment that it comes from, unless the army
 * has just one. While the unit uses one, the menu opens on the stratagems of its detachment, so that it can be
 * changed or cleared.
 */
export function StratagemMenu({
	side,
	unit,
	attackType,
	used,
	chosen,
	onChange,
}: StratagemMenuProps) {
	const usable = getDetachments(unit, useDatasheets(), useDetachments());
	const [isOpen, setIsOpen] = useState(false);
	// The id of the detachment whose stratagems are shown, or null while the player chooses one.
	const [shown, setShown] = useState<string | null>(null);
	const trigger = useRef<HTMLButtonElement>(null);
	if (usable.length === 0) return null;

	const detachments: Detachment[] = chosen.length > 0 ? chosen : usable;
	const [only] = detachments.length === 1 ? detachments : [];
	const current = isUsed(used, side, attackType) ? used : null;
	const detachment = detachments.find(({ id }) => id === shown);

	function changeOpen(open: boolean) {
		setIsOpen(open);
		// While it closes, the menu keeps showing the same step.
		if (open) setShown(current?.detachment ?? only?.id ?? null);
	}

	return (
		<div className="flex items-center gap-0.5">
			<Popover open={isOpen} onOpenChange={changeOpen}>
				<PopoverTrigger asChild>
					<Button
						ref={trigger}
						variant="ghost"
						size="sm"
						className={cn(
							"-ml-2.5 min-w-0 shrink",
							!current && "text-muted-foreground",
						)}
					>
						<Zap />
						<span className="truncate">
							{current?.name ?? "Use a stratagem"}
						</span>
						{current && (
							<span className="text-xs text-muted-foreground tabular-nums">
								{current.versions[current.version]?.cp} CP
							</span>
						)}
					</Button>
				</PopoverTrigger>
				<PopoverContent
					align="start"
					collisionPadding={16}
					// Each step of the menu focuses what it starts with.
					onOpenAutoFocus={(event) => event.preventDefault()}
					className="flex max-h-(--radix-popover-content-available-height) w-80 max-w-[calc(100vw-2rem)] flex-col p-0"
				>
					{detachment ? (
						<StratagemList
							side={side}
							unit={unit}
							attackType={attackType}
							detachment={detachment}
							used={current}
							onBack={only ? undefined : () => setShown(null)}
							onSelect={(selected) => {
								onChange(selected);
								changeOpen(false);
							}}
						/>
					) : (
						<DetachmentList
							detachments={detachments}
							chosen={current?.detachment}
							onSelect={setShown}
						/>
					)}
				</PopoverContent>
			</Popover>
			{current && (
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={`Remove ${current.name}`}
					onClick={() => {
						onChange(null);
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

interface DetachmentListProps {
	detachments: Detachment[];
	/** The id of the detachment of the stratagem that the unit uses. */
	chosen?: string;
	onSelect: (id: string) => void;
}

/** The detachments that the unit can use, by army if armies also take it as an ally. */
function DetachmentList({
	detachments,
	chosen,
	onSelect,
}: DetachmentListProps) {
	const input = useRef<HTMLInputElement>(null);
	useEffect(() => {
		// The keyboard of a phone would hide the options.
		if (!matchMedia("(pointer: coarse)").matches) input.current?.focus();
	}, []);
	const armies = [...new Set(detachments.map(({ army }) => army))];

	return (
		<Command>
			<CommandInput
				ref={input}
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
							.map(({ id, name }) => (
								<CommandItem
									key={id}
									value={name}
									onSelect={() => onSelect(id)}
								>
									{name}
									{id === chosen && <Check className="ml-auto" />}
									{id === chosen && <span className="sr-only">(selected)</span>}
								</CommandItem>
							))}
					</CommandGroup>
				))}
			</CommandList>
		</Command>
	);
}

const NONE: Record<Side, Record<AttackType, string>> = {
	attacker: { ranged: "None for shooting", melee: "None for fighting" },
	defender: { ranged: "None against shooting", melee: "None against fighting" },
};

interface StratagemListProps {
	side: Side;
	unit: BattleUnit;
	attackType: AttackType;
	detachment: Detachment;
	used: BattleStratagem | null;
	/** Goes back to the detachments, if there are several to choose from. */
	onBack?: () => void;
	/** Gets null if the player chooses the stratagem that the unit already uses. */
	onSelect: (used: BattleStratagem | null) => void;
}

/** The stratagems of the detachment that change this side of the fight, with what they do. */
function StratagemList({
	side,
	unit,
	attackType,
	detachment,
	used,
	onBack,
	onSelect,
}: StratagemListProps) {
	const list = useRef<HTMLDivElement>(null);
	useEffect(() => {
		list.current?.focus();
	}, []);
	const options = getStratagemOptions(
		getUnitStratagems(unit, useDatasheets(), useStratagems()).filter(
			(stratagem) => stratagem.detachment === detachment.id,
		),
		side,
		attackType,
	);
	const getValue = (id: string, version: number) => `${id}-${version}`;

	return (
		<>
			{onBack ? (
				<button
					type="button"
					onClick={onBack}
					aria-label={`${detachment.name}, change the detachment`}
					title="Change the detachment"
					className="flex h-9 shrink-0 items-center gap-2 border-b px-3 text-left text-sm transition-colors outline-none hover:bg-accent focus-visible:bg-accent"
				>
					<ChevronLeft className="size-4 shrink-0 text-muted-foreground" />
					<span className="truncate">{detachment.name}</span>
				</button>
			) : (
				<div className="flex h-9 shrink-0 items-center border-b px-3 text-sm text-muted-foreground">
					<span className="truncate">{detachment.name}</span>
				</div>
			)}
			<Command
				ref={list}
				defaultValue={used ? getValue(used.id, used.version) : undefined}
				className="outline-none"
			>
				<CommandList className="max-h-104">
					{options.length === 0 ? (
						<p className="py-6 text-center text-sm text-muted-foreground">
							{NONE[side][attackType]}
						</p>
					) : (
						<CommandGroup>
							{options.map(({ stratagem, version, cp, effects }) => {
								const value = getValue(stratagem.id, version);
								const isSelected =
									used?.id === stratagem.id && used.version === version;
								return (
									<CommandItem
										key={value}
										value={value}
										onSelect={() =>
											onSelect(isSelected ? null : { ...stratagem, version })
										}
										className="items-start"
									>
										<span className="min-w-0 flex-1">
											{stratagem.name}
											<span className="ml-1.5 text-xs text-muted-foreground tabular-nums">
												{cp} CP
											</span>
											<span className="block text-muted-foreground">
												{describeEffects(effects)}
											</span>
										</span>
										{isSelected && <Check className="mt-0.5" />}
										{isSelected && <span className="sr-only">(selected)</span>}
									</CommandItem>
								);
							})}
						</CommandGroup>
					)}
				</CommandList>
			</Command>
		</>
	);
}
