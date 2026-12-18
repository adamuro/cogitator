"use client";

import {
	ArrowLeft,
	Check,
	LoaderCircle,
	Pencil,
	RotateCw,
	X,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { canRebuild, type SavedFight } from "@/battle/saved";
import type { BattleUnit, Side } from "@/battle/types";
import { createCustomUnit, createUnit } from "@/battle/unit";
import {
	canTake,
	getArmies,
	getArmyUnits,
	matchesName,
	searchUnits,
} from "@/catalogue/search";
import type { Unit } from "@/catalogue/types";
import { Button } from "@/components/ui/button";
import {
	Command,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@/components/ui/command";
import { useCatalogue, useDatasheets } from "@/hooks/catalogue";
import { useSavedFights } from "@/hooks/saved-fights";
import { isTouchScreen } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { formatDate } from "./saved-fights";

/** How many matches from other armies are shown. */
const MAX_OTHERS = 100;

/** About how many armies there are, whose places are kept while they load. */
const ARMY_COUNT = 29;

/** How many saved units are shown above the armies, until the player searches for others. */
const MAX_SAVED = 10;

/** A unit that's in the fight already, which can be chosen once more. */
export interface FightingUnit {
	name: string;
	/** What it costs, or null if that isn't known. */
	points: number | null;
	onSelect: () => void;
}

interface UnitBrowserProps {
	/** The side that the unit is for, whose saved units come first. */
	side: Side;
	/** The army that's open at first. */
	army?: string;
	/** The id of the datasheet that's chosen already, which the list starts at. */
	chosen?: string;
	/** The units that the new one joins, which come first, with the saved ones. */
	inFight?: FightingUnit[];
	onSelect: (unit: BattleUnit) => void;
	/** Called with the unit that the player saved earlier and chose now. */
	onOpenSaved: (saved: SavedFight) => void;
	/** Closes what it's in, with a button next to the search. */
	onClose?: () => void;
	className?: string;
}

/** Shows the saved units and every army, every unit of an army, or the results of a search. */
export function UnitBrowser({
	side,
	army: initialArmy,
	chosen,
	inFight,
	onSelect,
	onOpenSaved,
	onClose,
	className,
}: UnitBrowserProps) {
	const [army, setArmy] = useState(initialArmy);
	const [query, setQuery] = useState("");
	const bar = useRef<HTMLDivElement>(null);
	const input = useRef<HTMLInputElement>(null);
	const list = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!isTouchScreen()) input.current?.focus({ preventScroll: true });
		list.current
			?.querySelector("[data-chosen]")
			?.scrollIntoView({ block: "center" });
	}, []);

	function openArmy(name?: string) {
		setArmy(name);
		setQuery("");
		// Another list starts at its top, wherever the player was in the last one.
		list.current?.scrollTo({ top: 0 });
		bar.current?.scrollIntoView({ block: "nearest" });
	}

	return (
		<Command
			shouldFilter={false}
			defaultValue={chosen}
			className={cn("rounded-none bg-transparent", className)}
			onKeyDown={({ key }) => {
				if (key === "Backspace" && !query) openArmy();
			}}
		>
			{/* The army is on a line of its own on phones. The header of the page would cover the bar without the margin. */}
			<div
				ref={bar}
				className="flex scroll-mt-16 flex-wrap items-center gap-2 border-b p-2"
			>
				{army && (
					<div className="max-sm:order-last max-sm:basis-full sm:max-w-[45%]">
						<Button
							variant="secondary"
							title="Back to all armies"
							aria-label={`${army}, back to all armies`}
							onClick={() => openArmy()}
							className="max-w-full"
						>
							<ArrowLeft />
							<span className="truncate">{army}</span>
						</Button>
					</div>
				)}
				<div className="min-w-0 flex-1 [&>div]:border-0">
					<CommandInput
						ref={input}
						value={query}
						onValueChange={setQuery}
						placeholder="Search units"
						className="text-base"
					/>
				</div>
				<Button
					variant="ghost"
					aria-label="Create a custom unit"
					onClick={() =>
						onSelect(createCustomUnit(query.trim() || "Custom unit"))
					}
				>
					<Pencil />
					<span className="hidden sm:block">Custom unit</span>
				</Button>
				{onClose && (
					<Button
						variant="ghost"
						size="icon"
						aria-label="Close"
						onClick={onClose}
					>
						<X />
					</Button>
				)}
			</div>
			<CommandList ref={list} className="max-h-none flex-1 p-2">
				<Choices
					side={side}
					query={query.trim()}
					army={army}
					chosen={chosen}
					inFight={inFight}
					onOpenArmy={openArmy}
					onOpenSaved={onOpenSaved}
					onSelect={(unit) =>
						onSelect(
							createUnit(
								unit,
								army && canTake(army, unit) ? army : unit.faction,
							),
						)
					}
				/>
			</CommandList>
		</Command>
	);
}

interface ChoicesProps {
	side: Side;
	query: string;
	army?: string;
	chosen?: string;
	inFight?: FightingUnit[];
	onOpenArmy: (army: string) => void;
	onOpenSaved: (saved: SavedFight) => void;
	onSelect: (unit: Unit) => void;
}

function Choices({
	side,
	query,
	army,
	chosen,
	inFight,
	onOpenArmy,
	onOpenSaved,
	onSelect,
}: ChoicesProps) {
	const { data: catalogue, isError, isFetching, refetch } = useCatalogue();
	const datasheets = useDatasheets();
	const { fights = [] } = useSavedFights(side);
	if (isError) {
		return (
			<Message>
				The units couldn't be loaded.
				{process.env.NODE_ENV === "development" &&
					' Run "npm run update-units" to download them.'}
				<Button
					variant="outline"
					disabled={isFetching}
					onClick={() => refetch()}
					className="mx-auto mt-4 flex"
				>
					{isFetching ? (
						<LoaderCircle className="animate-spin" />
					) : (
						<RotateCw />
					)}
					Try again
				</Button>
			</Message>
		);
	}
	if (!catalogue) {
		return query || army ? (
			<Message>Loading units…</Message>
		) : (
			<LoadingArmies />
		);
	}

	const { units } = catalogue;
	const fighting = (inFight ?? []).filter(
		({ name }) => !query || matchesName(name, query),
	);
	// A unit that takes the place of another one has its own button for the saved ones.
	const isSavedShown = !army || inFight !== undefined;
	const saved = fights.filter(
		(fight) =>
			(query ? matchesName(fight.name, query) : isSavedShown) &&
			canRebuild(fight, datasheets),
	);
	const ownUnits = (fighting.length > 0 || saved.length > 0) && (
		<>
			{fighting.length > 0 && <FightingUnits units={fighting} />}
			{saved.length > 0 && (
				<SavedUnits
					title={`Saved ${side}s`}
					saved={query ? saved : saved.slice(0, MAX_SAVED)}
					more={query ? 0 : saved.length - MAX_SAVED}
					onOpen={onOpenSaved}
				/>
			)}
		</>
	);
	if (!query && !army) {
		return (
			<>
				{ownUnits}
				<Columns title="Armies" className={ARMY_COLUMNS}>
					{[...getArmies(units)].map(([name, size]) => (
						<CommandItem
							key={name}
							onSelect={() => onOpenArmy(name)}
							className={cn(
								ARMY_ROW,
								"justify-between gap-4 px-4 py-4 text-base font-medium",
							)}
						>
							{name}
							{/* The name wraps on phones, but not the count. */}
							<span className="shrink-0 text-sm font-normal text-muted-foreground">
								{size} units
							</span>
						</CommandItem>
					))}
				</Columns>
			</>
		);
	}

	const groups = query
		? searchUnits(units, query, army)
		: getArmyUnits(units, army ?? "");
	if (groups.length === 0 && !ownUnits) {
		return <Message>No units found.</Message>;
	}

	const found = groups.map((group) => {
		// The chosen army is always complete.
		const limit =
			query && group.title !== army ? MAX_OTHERS : group.units.length;
		return (
			<Columns key={group.title} title={group.title}>
				{group.units.slice(0, limit).map((unit) => (
					<UnitItem
						key={unit.id}
						unit={unit}
						isChosen={unit.id === chosen}
						withBook={
							group.title !== army &&
							(Boolean(query) || hasNamesake(unit, group.units))
						}
						onSelect={() => onSelect(unit)}
					/>
				))}
				{group.units.length > limit && (
					<p className="px-2 py-1.5 text-sm text-muted-foreground">
						…and {group.units.length - limit} more. Type more to find them.
					</p>
				)}
			</Columns>
		);
	});
	return (
		<>
			{ownUnits}
			{found}
		</>
	);
}

const ARMY_COLUMNS = "[&_[cmdk-group-items]]:gap-2";
const ARMY_ROW = "mb-2 break-inside-avoid rounded-lg bg-muted";

/** Keeps the places of the armies while they load, so that what's below them doesn't move. */
function LoadingArmies() {
	return (
		<Columns title="Armies" className={ARMY_COLUMNS}>
			<p className="sr-only">Loading units…</p>
			{Array.from({ length: ARMY_COUNT }, (_, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: they're all the same
				<div key={index} className={cn(ARMY_ROW, "h-14 opacity-50")} />
			))}
		</Columns>
	);
}

/** Units that are in the fight already, with everything that was chosen for them. */
function FightingUnits({ units }: { units: FightingUnit[] }) {
	return (
		<Columns title="In this fight">
			{units.map(({ name, points, onSelect }) => (
				<CommandItem
					key={name}
					value={`again ${name}`}
					onSelect={onSelect}
					className="break-inside-avoid items-baseline justify-between gap-4"
				>
					<span className="min-w-0 wrap-break-word">{name}</span>
					<span className="text-muted-foreground">{points}</span>
				</CommandItem>
			))}
		</Columns>
	);
}

interface SavedUnitsProps {
	title: string;
	saved: SavedFight[];
	/** How many others there are. */
	more: number;
	onOpen: (saved: SavedFight) => void;
}

/** Units that the player saved, with everything that was chosen for them. */
function SavedUnits({ title, saved, more, onOpen }: SavedUnitsProps) {
	return (
		<Columns title={title}>
			{saved.map((unit) => (
				<CommandItem
					key={unit.id}
					value={unit.id}
					onSelect={() => onOpen(unit)}
					className="break-inside-avoid items-baseline justify-between gap-4"
				>
					<span className="min-w-0 wrap-break-word">{unit.name}</span>
					<span className="shrink-0 text-muted-foreground">
						{formatDate(unit.createdAt)}
					</span>
				</CommandItem>
			))}
			{more > 0 && (
				<p className="px-2 py-1.5 text-sm text-muted-foreground">
					…and {more} more. Type to find them.
				</p>
			)}
		</Columns>
	);
}

interface UnitItemProps {
	unit: Unit;
	isChosen: boolean;
	/** Shows which book it's from. */
	withBook: boolean;
	onSelect: () => void;
}

function UnitItem({ unit, isChosen, withBook, onSelect }: UnitItemProps) {
	return (
		<CommandItem
			value={unit.id}
			data-chosen={isChosen || undefined}
			onSelect={onSelect}
			className="break-inside-avoid items-baseline justify-between gap-4"
		>
			<span>
				{unit.name}
				{isChosen && <Check className="ml-1.5 inline align-text-bottom" />}
				{isChosen && <span className="sr-only">(selected)</span>}
				{withBook && (
					<span className="block text-xs text-muted-foreground">
						{unit.faction}
					</span>
				)}
			</span>
			<span className="text-muted-foreground">{unit.points[0]?.cost}</span>
		</CommandItem>
	);
}

/** Some chapters have their own version of a unit. */
function hasNamesake(unit: Unit, units: Unit[]): boolean {
	return units.some((other) => other !== unit && other.name === unit.name);
}

interface ColumnsProps {
	title: string;
	className?: string;
	children: ReactNode;
}

function Columns({ title, className, children }: ColumnsProps) {
	return (
		<CommandGroup
			heading={title}
			className={cn(
				"mb-2 [&_[cmdk-group-heading]]:text-sm [&_[cmdk-group-items]]:columns-2xs [&_[cmdk-group-items]]:gap-6",
				className,
			)}
		>
			{children}
		</CommandGroup>
	);
}

function Message({ children }: { children: ReactNode }) {
	return (
		<div className="px-4 py-12 text-center text-muted-foreground">
			{children}
		</div>
	);
}
