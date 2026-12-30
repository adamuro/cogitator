"use client";

import {
	ArrowLeft,
	Check,
	Pencil,
	RotateCw,
	Trash2,
	TriangleAlert,
	X,
} from "lucide-react";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { getPoints } from "@/battle/points";
import type { RebuiltUnit, RecentUnit } from "@/battle/recent";
import { canRebuild, type SavedFight } from "@/battle/saved";
import type { Place } from "@/battle/steps";
import type { BattleDetachment, BattleUnit, Side } from "@/battle/types";
import { createCustomUnit, createUnit, getUnitName } from "@/battle/unit";
import {
	canTake,
	getArmies,
	getArmyUnits,
	prepareSearch,
	type Search,
	searchUnits,
	splitByArmy,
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
import { useCatalogue, useDatasheets } from "@/hooks/catalogue";
import { useImportedLists, useMatchedList } from "@/hooks/imported-lists";
import { useRebuiltUnits } from "@/hooks/recent-units";
import { useSavedFights } from "@/hooks/saved-fights";
import { isTouchScreen } from "@/lib/touch";
import { cn } from "@/lib/utils";
import { describeProblems, getLoadout } from "@/lists/describe";
import type { StoredList } from "@/lists/stored";
import { ImportList } from "./import-list";
import { LoadoutLines } from "./loadout";
import { formatDate, SavedMark } from "./saved-fights";

/** How many matches from other armies are shown. */
const MAX_OTHERS = 100;

/** About how many armies there are, whose places are kept while they load. */
const ARMY_COUNT = 29;

/** How many of the units that the player used last are shown, which leaves the armies on the screen of a phone. */
const MAX_RECENT = 6;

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
	/** Where the player is: among all armies, or in one of them or in an imported list, and what they search for. */
	place: Place;
	/** Whether the choice starts there, where the units that the player used last come first, whatever army it is. */
	isStart?: boolean;
	/** Goes to another place. Also called with how far down the player was, unless it's the page that scrolls. */
	onVisit: (place: Place, top: number) => void;
	/** The id of the datasheet that's chosen already, which the list starts at unless there are recent units. */
	chosen?: string;
	/** The units that the player used last on that side. */
	recent: RecentUnit[];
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
 * Shows the units that the player used last, the saved ones, the imported lists and every army, every unit of an army or
 * of a list, or the results of a search.
 */
export function UnitBrowser({
	side,
	place,
	isStart = false,
	onVisit,
	chosen,
	recent,
	inFight,
	onSelect,
	onOpenSaved,
	onClose,
	className,
}: UnitBrowserProps) {
	const { army, list: listId, query = "", top = 0 } = place;
	const { data: catalogue } = useCatalogue();
	const { lists, shared, add, showShared, remove, canChange } =
		useImportedLists();
	const list = lists.find(({ id }) => id === listId);
	const toast = useToast();
	const bar = useRef<HTMLDivElement>(null);
	const input = useRef<HTMLInputElement>(null);
	const results = useRef<HTMLDivElement>(null);
	/** The army whose units come first, which units from other books are in if they can be. */
	const shownArmy = army ?? list?.army;
	const title = list?.name ?? army;
	const rebuilt = useRebuiltUnits(recent, side);
	const shownRecent =
		!query.trim() && (isStart || !title) ? rebuilt.slice(0, MAX_RECENT) : [];

	// Another place starts at its top, or where the player was when they left it.
	// biome-ignore lint/correctness/useExhaustiveDependencies: it's about each place
	useLayoutEffect(() => {
		results.current?.scrollTo({ top });
	}, [army, listId, query, top]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: it's about how the list starts
	useEffect(() => {
		if (!isTouchScreen()) input.current?.focus({ preventScroll: true });
		if (shownRecent.length > 0) return;
		results.current
			?.querySelector("[data-chosen]")
			?.scrollIntoView({ block: "center" });
	}, []);

	const visit = (visited: Place) =>
		onVisit(visited, results.current?.scrollTop ?? 0);
	/** Opens an army or an imported list, or with neither all of them. */
	function open(opened: Place = {}) {
		visit(opened);
		bar.current?.scrollIntoView({ block: "nearest" });
	}
	const openArmy = (name?: string) => open({ army: name });

	/** Deletes a list at once, which the player can take back from the toast. */
	function deleteList(deleted: StoredList) {
		const putBack = deleted === shared ? showShared : add;
		remove(deleted.id);
		open();
		toast({
			icon: Trash2,
			message: "Deleted",
			name: deleted.name,
			onUndo: () => putBack(deleted),
		});
	}

	return (
		<Command
			shouldFilter={false}
			defaultValue={shownRecent.length > 0 ? undefined : chosen}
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
						{list && canChange(list.id) && (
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
						onValueChange={(query) => visit({ army, list: listId, query })}
						onFocus={() => catalogue && prepareSearch(catalogue.units)}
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
				<ImportList onImport={(imported) => open({ list: imported.id })} />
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
					recent={shownRecent}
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
					onSelectReady={onSelect}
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
	/** Those of the units that the player used last that are shown here. */
	recent: RebuiltUnit[];
	inFight?: FightingUnit[];
	onOpenArmy: (army: string) => void;
	onOpenList: (id: string) => void;
	onOpenSaved: (saved: SavedFight) => void;
	onSelect: (unit: Unit) => void;
	/** Called with a unit that's set up already, as a list or the player had it, and the detachments of its army. */
	onSelectReady: (unit: BattleUnit, detachments?: BattleDetachment[]) => void;
}

function Choices({
	side,
	query,
	army,
	list,
	lists,
	chosen,
	recent,
	inFight,
	onOpenArmy,
	onOpenList,
	onOpenSaved,
	onSelect,
	onSelectReady,
}: ChoicesProps) {
	const { data: catalogue, isError, retry } = useCatalogue();
	const datasheets = useDatasheets();
	const { fights = [] } = useSavedFights(side);
	if (isError) {
		return (
			<Message>
				The units couldn't be loaded.
				{process.env.NODE_ENV === "development" &&
					' Run "npm run update-units" to download them.'}
				<Button variant="outline" onClick={retry} className="mx-auto mt-4 flex">
					<RotateCw />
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
	const search = query ? searchUnits(units, query) : null;
	const fighting = (inFight ?? []).filter(
		({ name }) => !search || search.matches(name),
	);
	// A unit that takes the place of another one has its own button for the saved ones.
	const isSavedShown = (!army && !list) || inFight !== undefined;
	const saved = fights.filter(
		(fight) =>
			(search ? search.matches(fight.name) : isSavedShown) &&
			canRebuild(fight, datasheets),
	);
	const ownUnits = [fighting, recent, saved].some(
		({ length }) => length > 0,
	) && (
		<>
			{fighting.length > 0 && <FightingUnits units={fighting} />}
			{recent.length > 0 && (
				<RecentUnits
					side={side}
					units={recent}
					onSelect={onSelectReady}
					onOpenSaved={onOpenSaved}
				/>
			)}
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
				<ListUnits list={list} search={search} onSelect={onSelectReady} />
				{search && groups(splitByArmy(search.units, list.army), list.army)}
			</>
		);
	}
	if (!search && !army) {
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

	const found = search
		? splitByArmy(search.units, army)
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

/** The lists that the player imported, which open like armies, and the one of a link. */
function ListRows({ lists, onOpen }: ListRowsProps) {
	const { shared } = useImportedLists();
	const describe = (list: StoredList) =>
		[list.army !== list.name && list.army, list === shared && "From a link"]
			.filter(Boolean)
			.join(" · ");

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
						<span className="block text-sm font-normal text-muted-foreground">
							{describe(stored)}
						</span>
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
	/** What the player is looking for, if it isn't all of them. */
	search: Search | null;
	onSelect: (unit: BattleUnit, detachments: BattleDetachment[]) => void;
}

/**
 * The units of a list, set up as it has them, with what they attack with, and what the list has for them that they
 * couldn't be set up with. The heading names the army and the detachments, which come with the units.
 */
function ListUnits({ list, search, onSelect }: ListUnitsProps) {
	// The full profiles say which wargear changes no fight, which lists can name without a problem.
	const found = useMatchedList(list);
	if (!found) return <Message>Loading units…</Message>;

	const { list: matched, detachments } = found;
	const shown = matched.units
		.map((imported, index) => ({ ...imported, index }))
		.filter(({ unit }) => !search || search.matches(getUnitName(unit)));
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
			{!search && matched.missing.length > 0 && (
				<p className="flex gap-1.5 px-2 py-1.5 text-sm text-muted-foreground">
					<TriangleAlert className="mt-[0.2em] size-3.5 shrink-0 opacity-70" />
					<span>Not found: {matched.missing.join(", ")}</span>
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
	return (
		// The loadout goes below the points too, so that long names of weapons fit on narrow phones.
		<CommandItem
			value={value}
			onSelect={onSelect}
			className="grid break-inside-avoid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-0"
		>
			<span className="min-w-0 wrap-break-word">{getUnitName(unit)}</span>
			<span className="text-muted-foreground">{getPoints(unit)}</span>
			<LoadoutLines
				loadout={getLoadout(unit)}
				problems={problems}
				className="col-span-full"
			/>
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
				<ReadyUnit
					key={name}
					value={`again ${name}`}
					name={name}
					points={points}
					onSelect={onSelect}
				/>
			))}
		</Columns>
	);
}

interface RecentUnitsProps {
	side: Side;
	units: RebuiltUnit[];
	onSelect: (unit: BattleUnit, detachments?: BattleDetachment[]) => void;
	onOpenSaved: (saved: SavedFight) => void;
}

/**
 * The units that the player used last, as they had them. Saved ones have the names that the player gave them, and open
 * as they were saved. Those with the same name say which army they're from.
 */
function RecentUnits({ side, units, onSelect, onOpenSaved }: RecentUnitsProps) {
	const getName = ({ unit, saved }: RebuiltUnit) =>
		saved?.name ?? getUnitName(unit);
	const names = units.map(getName);
	return (
		<Columns title={`Recent ${side}s`}>
			{units.map((recent, index) => {
				const { key, unit, detachments, saved } = recent;
				const name = getName(recent);
				return (
					<ReadyUnit
						key={key}
						value={`recent ${key}`}
						name={name}
						mark={saved && <SavedMark side={side} className="ml-1.5" />}
						army={
							names.some((other, place) => other === name && place !== index)
								? unit.army
								: undefined
						}
						points={getPoints(unit)}
						onSelect={() => {
							if (saved) return onOpenSaved(saved);
							// An army without any keeps those that it has in the fight.
							onSelect(unit, detachments.length > 0 ? detachments : undefined);
						}}
					/>
				);
			})}
		</Columns>
	);
}

interface ReadyUnitProps {
	value: string;
	name: string;
	/** What comes after the name, such as the mark of a saved unit. */
	mark?: ReactNode;
	/** Shown below the name, if it takes that to tell the unit from another one. */
	army?: string;
	points: number | null;
	onSelect: () => void;
}

/** A unit that's set up already, with what it costs that way. */
function ReadyUnit({
	value,
	name,
	mark,
	army,
	points,
	onSelect,
}: ReadyUnitProps) {
	return (
		<CommandItem
			value={value}
			onSelect={onSelect}
			className="break-inside-avoid items-baseline justify-between gap-4"
		>
			<span className="min-w-0 wrap-break-word">
				{name}
				{mark}
				{army && (
					<span className="block text-xs text-muted-foreground">{army}</span>
				)}
			</span>
			<span className="text-muted-foreground">{points}</span>
		</CommandItem>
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
