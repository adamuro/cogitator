"use client";

import {
	ArrowLeft,
	Check,
	LoaderCircle,
	Pencil,
	RotateCw,
	Trash2,
	TriangleAlert,
	X,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { getPoints } from "@/battle/points";
import { canRebuild, type SavedFight } from "@/battle/saved";
import type { BattleDetachment, BattleUnit, Side } from "@/battle/types";
import { createCustomUnit, createUnit, getUnitName } from "@/battle/unit";
import {
	canTake,
	getArmies,
	getArmyUnits,
	matchesName,
	searchUnits,
	type UnitGroup,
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
import { useToast } from "@/components/ui/toast";
import {
	useCatalogue,
	useDatasheets,
	useDetachmentsById,
	useDetails,
} from "@/hooks/catalogue";
import { useImportedLists } from "@/hooks/imported-lists";
import { useSavedFights } from "@/hooks/saved-fights";
import { isTouchScreen } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { describeLoadout, describeProblems } from "@/lists/describe";
import { matchList } from "@/lists/match";
import type { StoredList } from "@/lists/stored";
import { ImportList } from "./import-list";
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
	/** Called with the chosen unit, and the detachments of the list that it's from, if it's from one. */
	onSelect: (unit: BattleUnit, detachments?: BattleDetachment[]) => void;
	/** Called with the unit that the player saved earlier and chose now. */
	onOpenSaved: (saved: SavedFight) => void;
	/** Closes what it's in, with a button next to the search. */
	onClose?: () => void;
	className?: string;
}

/**
 * Shows the saved units, the imported lists and every army, every unit of an army or of a list, or the results of a
 * search.
 */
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
	const [listId, setListId] = useState<string>();
	const [query, setQuery] = useState("");
	const { lists, add, remove, restore } = useImportedLists();
	const list = lists.find(({ id }) => id === listId);
	const toast = useToast();
	const bar = useRef<HTMLDivElement>(null);
	const input = useRef<HTMLInputElement>(null);
	const results = useRef<HTMLDivElement>(null);
	/** The army whose units come first, which units from other books are in if they can be. */
	const shownArmy = army ?? list?.army;
	const title = list?.name ?? army;

	useEffect(() => {
		if (!isTouchScreen()) input.current?.focus({ preventScroll: true });
		results.current
			?.querySelector("[data-chosen]")
			?.scrollIntoView({ block: "center" });
	}, []);

	/** Opens an army or an imported list, or with neither all of them. */
	function open(opened: { army?: string; list?: string } = {}) {
		setArmy(opened.army);
		setListId(opened.list);
		setQuery("");
		// Another list starts at its top, wherever the player was in the last one.
		results.current?.scrollTo({ top: 0 });
		bar.current?.scrollIntoView({ block: "nearest" });
	}
	const openArmy = (name?: string) => open({ army: name });

	/** Deletes a list at once, which the player can take back from the toast. */
	function deleteList(deleted: StoredList) {
		const index = lists.indexOf(deleted);
		remove(deleted.id);
		open();
		toast({
			icon: Trash2,
			message: "Deleted",
			name: deleted.name,
			onUndo: () => restore(deleted, index),
		});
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
				{title && (
					<div className="flex min-w-0 gap-1 max-sm:order-last max-sm:basis-full sm:max-w-[45%]">
						<Button
							variant="secondary"
							title="Back to all armies"
							aria-label={`${title}, back to all armies`}
							onClick={() => openArmy()}
							className="min-w-0"
						>
							<ArrowLeft />
							<span className="truncate">{title}</span>
						</Button>
						{list && (
							<Button
								variant="ghost"
								size="icon"
								title="Delete the list"
								aria-label={`Delete ${list.name}`}
								onClick={() => deleteList(list)}
							>
								<Trash2 />
							</Button>
						)}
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
				<ImportList
					onImport={(imported) => {
						add(imported);
						open({ list: imported.id });
					}}
				/>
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
			<CommandList ref={results} className="max-h-none flex-1 p-2">
				<Choices
					side={side}
					query={query.trim()}
					army={army}
					list={list}
					lists={lists}
					chosen={chosen}
					inFight={inFight}
					onOpenArmy={openArmy}
					onOpenList={(id) => open({ list: id })}
					onOpenSaved={onOpenSaved}
					onSelect={(unit) =>
						onSelect(
							createUnit(
								unit,
								shownArmy && canTake(shownArmy, unit)
									? shownArmy
									: unit.faction,
							),
						)
					}
					onSelectImported={onSelect}
				/>
			</CommandList>
		</Command>
	);
}

interface ChoicesProps {
	side: Side;
	query: string;
	army?: string;
	/** The imported list that's open. */
	list?: StoredList;
	lists: StoredList[];
	chosen?: string;
	inFight?: FightingUnit[];
	onOpenArmy: (army: string) => void;
	onOpenList: (id: string) => void;
	onOpenSaved: (saved: SavedFight) => void;
	onSelect: (unit: Unit) => void;
	/** Called with a unit of a list, set up as the list has it, and the detachments of the list. */
	onSelectImported: (unit: BattleUnit, detachments: BattleDetachment[]) => void;
}

function Choices({
	side,
	query,
	army,
	list,
	lists,
	chosen,
	inFight,
	onOpenArmy,
	onOpenList,
	onOpenSaved,
	onSelect,
	onSelectImported,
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
	const isSavedShown = (!army && !list) || inFight !== undefined;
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
	const groups = (shown: UnitGroup[], shownArmy?: string) => (
		<UnitGroups
			groups={shown}
			army={shownArmy}
			query={query}
			chosen={chosen}
			onSelect={onSelect}
		/>
	);
	if (list) {
		return (
			<>
				{ownUnits}
				<ListUnits list={list} query={query} onSelect={onSelectImported} />
				{query && groups(searchUnits(units, query, list.army), list.army)}
			</>
		);
	}
	if (!query && !army) {
		return (
			<>
				{ownUnits}
				{lists.length > 0 && <ListRows lists={lists} onOpen={onOpenList} />}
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

	const found = query
		? searchUnits(units, query, army)
		: getArmyUnits(units, army ?? "");
	// The lists of the army are a step away, as when a unit from one is changed.
	const armyLists = query ? [] : lists.filter((stored) => stored.army === army);
	if (found.length === 0 && !ownUnits) {
		return <Message>No units found.</Message>;
	}

	return (
		<>
			{ownUnits}
			{armyLists.length > 0 && (
				<ListRows lists={armyLists} onOpen={onOpenList} />
			)}
			{groups(found, army)}
		</>
	);
}

interface UnitGroupsProps {
	groups: UnitGroup[];
	/** The army that's open, whose units are all shown. */
	army?: string;
	query: string;
	chosen?: string;
	onSelect: (unit: Unit) => void;
}

/** The units of an army, or those that a search found, by the books that they're from. */
function UnitGroups({
	groups,
	army,
	query,
	chosen,
	onSelect,
}: UnitGroupsProps) {
	return groups.map((group) => {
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
}

interface ListRowsProps {
	lists: StoredList[];
	onOpen: (id: string) => void;
}

/** The lists that the player imported, which open like armies. */
function ListRows({ lists, onOpen }: ListRowsProps) {
	return (
		<Columns title="Lists" className={ARMY_COLUMNS}>
			{lists.map((stored) => (
				<CommandItem
					key={stored.id}
					value={`list ${stored.id}`}
					onSelect={() => onOpen(stored.id)}
					className={cn(
						ARMY_ROW,
						"justify-between gap-4 px-4 py-4 text-base font-medium",
					)}
				>
					<span className="min-w-0 wrap-break-word">
						{stored.name}
						{stored.army && stored.army !== stored.name && (
							<span className="block text-sm font-normal text-muted-foreground">
								{stored.army}
							</span>
						)}
					</span>
					<span className="shrink-0 text-sm font-normal text-muted-foreground">
						{stored.size} {stored.size === 1 ? "unit" : "units"}
					</span>
				</CommandItem>
			))}
		</Columns>
	);
}

interface ListUnitsProps {
	list: StoredList;
	query: string;
	onSelect: (unit: BattleUnit, detachments: BattleDetachment[]) => void;
}

/**
 * The units of a list, set up as it has them, with what they attack with, and what the list has for them that they
 * couldn't be set up with. The heading names the army and the detachments, which come with the units.
 */
function ListUnits({ list, query, onSelect }: ListUnitsProps) {
	const { data: catalogue } = useCatalogue();
	// The full profiles say which wargear changes no fight, which lists can name without a problem.
	const details = useDetails();
	const byId = useDetachmentsById();
	const isReady = details.data !== undefined || details.isError;
	const matched = useMemo(
		() =>
			catalogue && isReady
				? matchList(list.list, catalogue, details.data)
				: null,
		[list, catalogue, isReady, details.data],
	);
	if (!matched) return <Message>Loading units…</Message>;

	const detachments = matched.detachments.flatMap((id) => {
		const detachment = byId.get(id);
		return detachment ? [detachment] : [];
	});
	const shown = matched.units
		.map((imported, index) => ({ ...imported, index }))
		.filter(({ unit }) => !query || matchesName(getUnitName(unit), query));
	if (shown.length === 0) return null;

	const heading = [matched.army, ...detachments.map(({ name }) => name)]
		.filter(Boolean)
		.join(" · ");
	return (
		<Columns title={heading || list.name}>
			{shown.map(({ unit, problems, index }) => (
				<ListUnit
					key={index}
					value={`list ${list.id} ${index}`}
					unit={unit}
					problems={describeProblems(problems)}
					onSelect={() => onSelect(unit, detachments)}
				/>
			))}
			{!query && matched.missing.length > 0 && (
				<p className="px-2 py-1.5 text-sm text-muted-foreground">
					Not found: {matched.missing.join(", ")}
				</p>
			)}
		</Columns>
	);
}

interface ListUnitProps {
	value: string;
	unit: BattleUnit;
	/** What the list has that the unit couldn't be set up with, or nothing. */
	problems: string;
	onSelect: () => void;
}

function ListUnit({ value, unit, problems, onSelect }: ListUnitProps) {
	const loadout = describeLoadout(unit);
	return (
		<CommandItem
			value={value}
			onSelect={onSelect}
			className="break-inside-avoid items-baseline justify-between gap-4"
		>
			<span className="min-w-0">
				<span className="wrap-break-word">{getUnitName(unit)}</span>
				{loadout && (
					<span className="block text-xs text-muted-foreground">{loadout}</span>
				)}
				{problems && (
					<span className="mt-0.5 flex gap-1 text-xs text-muted-foreground">
						<TriangleAlert className="mt-px size-3 shrink-0" />
						<span>{problems}</span>
					</span>
				)}
			</span>
			<span className="shrink-0 text-muted-foreground">{getPoints(unit)}</span>
		</CommandItem>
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
