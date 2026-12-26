"use client";

import { Check, ChevronLeft, ChevronRight, X, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { describeAbilities } from "@/battle/describe";
import {
	chooseOption,
	getDetachments,
	getStratagemOptions,
	getUnitStratagems,
	isOptionUsed,
	isUsed,
	type StratagemOption,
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
import { useBack } from "@/hooks/back";
import {
	useDatasheets,
	useDetachments,
	useStratagems,
} from "@/hooks/catalogue";
import { isTouchScreen } from "@/lib/touch";
import { cn } from "@/lib/utils";
import type { AttackType } from "@/simulation/types";

interface StratagemMenuProps {
	side: Side;
	unit: BattleUnit;
	/** Missing for a defender that's attacked in both ways. */
	attackType?: AttackType;
	/** The stratagem that the side uses, which may be for the other type of attack. */
	used: BattleStratagem | null;
	/** Those that are used for other units in the same phase, with the names of the units, by their ids. */
	taken?: ReadonlyMap<string, string>;
	/** The detachments of the army, whose stratagems it can use. Without any, it can use those of every one. */
	chosen: BattleDetachment[];
	onChange: (used: BattleStratagem | null) => void;
}

/**
 * Chooses the stratagem that the unit is targeted with: a core one, or one of a detachment, which is chosen first
 * unless the army has just one. While the unit uses one, the menu opens where that is, so that it can be changed or
 * cleared.
 */
export function StratagemMenu({
	side,
	unit,
	attackType,
	used,
	taken,
	chosen,
	onChange,
}: StratagemMenuProps) {
	const datasheets = useDatasheets();
	const usable = getDetachments(unit, datasheets, useDetachments());
	const stratagems = getUnitStratagems(unit, datasheets, useStratagems());
	const [isOpen, setIsOpen] = useState(false);
	// The id of the detachment whose stratagems are shown, or null while the player chooses one.
	const [shown, setShown] = useState<string | null>(null);
	/** Whether the player chose it in the menu, rather than that it opened there. */
	const [isChosen, setIsChosen] = useState(false);
	const show = (id: string | null) => {
		setShown(id);
		setIsChosen(id !== null);
	};
	useBack(isOpen && isChosen, () => show(null));
	const trigger = useRef<HTMLButtonElement>(null);
	if (usable.length === 0 && stratagems.length === 0) return null;

	const detachments: Detachment[] = chosen.length > 0 ? chosen : usable;
	const [only] = detachments.length === 1 ? detachments : [];
	const current = isUsed(used, side, attackType) ? used : null;
	const detachment = only
		? undefined
		: detachments.find(({ id }) => id === shown);

	function changeOpen(open: boolean) {
		setIsOpen(open);
		setIsChosen(false);
		// While it closes, the menu keeps showing the same step.
		if (open) setShown(current?.detachment ?? null);
	}

	/** The options of a detachment, or the core ones without any. */
	const getGroup = (source?: Detachment): StratagemGroupProps => ({
		unit,
		options: getStratagemOptions(
			unit,
			stratagems.filter((stratagem) => stratagem.detachment === source?.id),
			side,
			attackType,
		),
		used: current,
		taken,
		none: attackType ? NONE[side][attackType] : "None against attacks",
		onSelect: (selected) => {
			onChange(selected);
			changeOpen(false);
		},
	});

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
						<DetachmentStep
							detachment={detachment}
							group={getGroup(detachment)}
							onBack={() => show(null)}
						/>
					) : (
						<FirstStep
							core={getGroup()}
							detachments={detachments}
							group={only && getGroup(only)}
							onSelect={show}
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

interface FirstStepProps {
	/** The core stratagems. */
	core: StratagemGroupProps;
	detachments: Detachment[];
	/** The stratagems of the detachment, if there's just one. */
	group?: StratagemGroupProps;
	/** Shows the stratagems of a detachment. */
	onSelect: (id: string) => void;
}

/**
 * The core stratagems, and then the detachments that the unit can use, by army if other armies take it as an ally. If
 * there's just one, its stratagems are there instead.
 */
function FirstStep({ core, detachments, group, onSelect }: FirstStepProps) {
	const list = useRef<HTMLDivElement>(null);
	const input = useRef<HTMLInputElement>(null);
	useEffect(() => {
		if (!input.current) list.current?.focus();
		else if (!isTouchScreen()) input.current.focus();
	}, []);
	const armies = [...new Set(detachments.map(({ army }) => army))];
	const { used } = core;

	return (
		<Command
			ref={list}
			defaultValue={getValueOfUsed([core, ...(group ? [group] : [])])}
			className="outline-none"
		>
			{detachments.length > 1 && (
				<CommandInput ref={input} placeholder="Search" className="text-base" />
			)}
			<CommandList className="max-h-104">
				<CommandEmpty>Nothing found.</CommandEmpty>
				<StratagemGroup {...core} heading="Core stratagems" />
				{group ? (
					<StratagemGroup {...group} heading={detachments[0]?.name} />
				) : (
					armies.map((army) => (
						<CommandGroup
							key={army}
							heading={armies.length > 1 ? army : "Detachments"}
						>
							{detachments
								.filter((detachment) => detachment.army === army)
								.map(({ id, name }) => (
									<CommandItem
										key={id}
										value={name}
										onSelect={() => onSelect(id)}
									>
										<span className="min-w-0 flex-1">{name}</span>
										{id === used?.detachment && <Check />}
										{id === used?.detachment && (
											<span className="sr-only">(selected)</span>
										)}
										<ChevronRight />
									</CommandItem>
								))}
						</CommandGroup>
					))
				)}
			</CommandList>
		</Command>
	);
}

interface DetachmentStepProps {
	detachment: Detachment;
	/** Its stratagems. */
	group: StratagemGroupProps;
	/** Goes back to the first step. */
	onBack: () => void;
}

/** The stratagems of one of several detachments. */
function DetachmentStep({ detachment, group, onBack }: DetachmentStepProps) {
	const list = useRef<HTMLDivElement>(null);
	useEffect(() => {
		list.current?.focus();
	}, []);

	return (
		<>
			<button
				type="button"
				onClick={onBack}
				aria-label={`${detachment.name}, back to all stratagems`}
				title="Back to all stratagems"
				className="flex h-9 shrink-0 items-center gap-2 border-b px-3 text-left text-sm transition-colors outline-none hover:bg-accent focus-visible:bg-accent"
			>
				<ChevronLeft className="size-4 shrink-0 text-muted-foreground" />
				<span className="truncate">{detachment.name}</span>
			</button>
			<Command
				ref={list}
				defaultValue={getValueOfUsed([group])}
				className="outline-none"
			>
				<CommandList className="max-h-104">
					<StratagemGroup {...group} />
				</CommandList>
			</Command>
		</>
	);
}

const NONE: Record<Side, Record<AttackType, string>> = {
	attacker: { ranged: "None for shooting", melee: "None for fighting" },
	defender: { ranged: "None against shooting", melee: "None against fighting" },
};

interface StratagemGroupProps {
	unit: BattleUnit;
	/** Those that change this side of the fight. */
	options: StratagemOption[];
	used: BattleStratagem | null;
	/** The units that others are used for, which can't be used again in the same phase. */
	taken?: ReadonlyMap<string, string>;
	heading?: string;
	/** Says that there are no options. */
	none: string;
	/** Gets null if the player chooses the stratagem that the unit already uses. */
	onSelect: (used: BattleStratagem | null) => void;
}

/** Stratagems that the unit can use, with what they do. */
function StratagemGroup({
	unit,
	options,
	used,
	taken,
	heading,
	none,
	onSelect,
}: StratagemGroupProps) {
	return (
		<CommandGroup heading={heading}>
			{options.length === 0 && (
				<p className="px-2 py-1.5 text-sm text-muted-foreground">{none}</p>
			)}
			{options.map((option) => {
				const { stratagem, cp, abilities, model } = option;
				const value = getValue(option);
				const isSelected = isOptionUsed(option, used);
				const user = isSelected ? undefined : taken?.get(stratagem.id);
				const isAlone = unit.models.every(
					({ id, count }) => count === (id === model?.id ? 1 : 0),
				);
				return (
					<CommandItem
						key={value}
						value={value}
						disabled={user !== undefined}
						onSelect={() => onSelect(isSelected ? null : chooseOption(option))}
						className="items-start"
					>
						<span className="min-w-0 flex-1">
							{stratagem.name}
							<span className="ml-1.5 text-xs text-muted-foreground tabular-nums">
								{cp} CP
							</span>
							<span className="block text-muted-foreground">
								{user ? `Used for ${user}` : describeAbilities(abilities)}
								{!user && model && !isAlone && ` for ${model.name}`}
							</span>
						</span>
						{isSelected && <Check className="mt-0.5" />}
						{isSelected && <span className="sr-only">(selected)</span>}
					</CommandItem>
				);
			})}
		</CommandGroup>
	);
}

/** What tells an option apart in the list, which starts with its name so that the search finds it. */
function getValue({ stratagem, version, model }: StratagemOption): string {
	return [stratagem.name, stratagem.id, version, model?.id]
		.filter((part) => part !== undefined)
		.join(" ");
}

/** Returns the option that the unit uses, which a list starts on. */
function getValueOfUsed(groups: StratagemGroupProps[]): string | undefined {
	const option = groups
		.flatMap(({ options, used }) =>
			options.filter((option) => isOptionUsed(option, used)),
		)
		.at(0);
	return option && getValue(option);
}
