"use client";

import {
	Bookmark,
	ChevronRight,
	ChevronsUpDown,
	Trophy,
	X,
} from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { ATTACK_TYPES } from "@/battle/describe";
import { formatChance, formatCount } from "@/battle/outcome";
import {
	getAttackingArmy,
	getCandidates,
	getListBattle,
	getListCandidates,
	getRankedArmies,
	getRankedBattle,
	type Ranking,
} from "@/battle/ranking";
import type { RankedCandidate } from "@/battle/ranking-worker";
import type { SavedFight } from "@/battle/saved";
import type { Battle } from "@/battle/types";
import { getUnitName } from "@/battle/unit";
import type { Unit } from "@/catalogue/types";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { OptionMenu } from "@/components/ui/option-menu";
import { Choice } from "@/components/ui/toggle";
import { useCatalogue } from "@/hooks/catalogue";
import { useImportedLists, useMatchedList } from "@/hooks/imported-lists";
import { type RankedArmy, useRanking, useSavedAttacks } from "@/hooks/ranking";
import { ItemList } from "./loadout";

/** What stands in for a value that there isn't. */
const NO_VALUE = "–";

/** What the units to rank are of: an army, or a list that the player imported, by its id. */
type Source = { army: string } | { list: string };

interface BestAttackersProps {
	/** The attack whose attacker the chosen unit takes the place of. */
	attack: Battle;
	/**
	 * Called with the attack of the unit that the player chose, with the weapons that it was ranked with, and with the
	 * saved attacker that it is, if it's one.
	 */
	onChoose: (attack: Battle, saved?: SavedFight) => void;
}

/**
 * Opens a list of the units of an army, with the saved attackers that belong to it, or of a list that the player
 * imported, sorted by how few points of them it takes to destroy the defender.
 */
export function BestAttackers({
	attack: current,
	onChoose,
}: BestAttackersProps) {
	const { data: catalogue } = useCatalogue();
	const [isOpen, setIsOpen] = useState(false);
	const attack = useWhileOpen(current, isOpen);
	// The player is likely to bring the list that they chose to the next fight too.
	const [lastList, setLastList] = useState<string>();
	if (!catalogue || !attack.defender) return null;

	return (
		<Dialog open={isOpen} onOpenChange={setIsOpen}>
			<DialogTrigger asChild>
				<button type="button" className={RANKING_BUTTON}>
					<Trophy className="size-4 shrink-0 text-primary" />
					Best attackers
					<ChevronRight className="ml-auto size-4 shrink-0 text-muted-foreground" />
				</button>
			</DialogTrigger>
			<RankingContent>
				<RankedUnits
					attack={attack}
					target={getUnitName(attack.defender)}
					units={catalogue.units}
					lastList={lastList}
					onChangeSource={(source) =>
						setLastList("list" in source ? source.list : undefined)
					}
					onChoose={(chosen, saved) => {
						onChoose(chosen, saved);
						setIsOpen(false);
					}}
				/>
			</RankingContent>
		</Dialog>
	);
}

/** What a button that opens a ranking looks like, here and wherever else one opens. */
export const RANKING_BUTTON =
	"flex w-full items-center gap-2.5 rounded-lg bg-muted px-4 py-2.5 text-left leading-tight font-medium transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent";

interface ListRankingProps extends BestAttackersProps {
	/** The id of the list whose units are ranked, or null while they aren't. */
	list: string | null;
	onClose: () => void;
	/** Puts the focus back where it belongs once it closes, since no button of its own opened it. */
	onCloseAutoFocus: (event: Event) => void;
}

/** The same for the units of a list, opened from somewhere else, such as the lists that the player imported. */
export function ListRanking({
	attack: current,
	list,
	onChoose,
	onClose,
	onCloseAutoFocus,
}: ListRankingProps) {
	const { data: catalogue } = useCatalogue();
	const isOpen = list !== null;
	const attack = useWhileOpen(current, isOpen);
	const shown = useWhileOpen(list, isOpen);
	if (!catalogue || !attack.defender) return null;

	return (
		<Dialog
			open={isOpen}
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			{shown !== null && (
				<RankingContent onCloseAutoFocus={onCloseAutoFocus}>
					<RankedUnits
						key={shown}
						attack={attack}
						target={getUnitName(attack.defender)}
						units={catalogue.units}
						source={{ list: shown }}
						onChoose={(chosen, saved) => {
							onChoose(chosen, saved);
							onClose();
						}}
					/>
				</RankingContent>
			)}
		</Dialog>
	);
}

/**
 * Follows a value while a dialog is open. While it closes, the value stays what it was, so that the ranking doesn't start
 * again for the attacker that the player chose from it.
 */
function useWhileOpen<T>(value: T, isOpen: boolean): T {
	const [last, setLast] = useState(value);
	if (isOpen && value !== last) setLast(value);
	return isOpen ? value : last;
}

/** The dialog that a ranking is in. It takes the focus itself, so that it doesn't start on one of its buttons. */
function RankingContent({
	children,
	onCloseAutoFocus,
}: {
	children: ReactNode;
	onCloseAutoFocus?: (event: Event) => void;
}) {
	return (
		<DialogContent
			showCloseButton={false}
			onOpenAutoFocus={(event) => {
				event.preventDefault();
				if (event.currentTarget instanceof HTMLElement) {
					event.currentTarget.focus();
				}
			}}
			onCloseAutoFocus={onCloseAutoFocus}
			className="flex h-[min(60rem,90dvh)] flex-col gap-0 overflow-hidden bg-card p-0 outline-none sm:max-w-3xl"
		>
			{children}
		</DialogContent>
	);
}

interface RankedUnitsProps extends BestAttackersProps {
	/** The name of the defender. */
	target: string;
	/** Every unit of the catalogue. */
	units: Unit[];
	/** The id of the list that the player chose last time, if they did. */
	lastList?: string;
	/** The units to rank first, in place of those of the attacker's army or of the list that the player chose last. */
	source?: Source;
	onChangeSource?: (source: Source) => void;
}

/**
 * The list, for the army or the imported list and the type of attack that the player chooses. It starts with the units
 * that it's given, if it is, or else with the attacker's army, or with the list that the player chose last time, if
 * that's for the same army.
 */
function RankedUnits({
	attack,
	target,
	units,
	lastList,
	source: first,
	onChangeSource,
	onChoose,
}: RankedUnitsProps) {
	const armies = useMemo(() => getRankedArmies(units), [units]);
	const { lists } = useImportedLists();
	const [source, setSource] = useState((): Source | undefined => {
		if (first) return first;
		const own = getAttackingArmy(attack, units);
		const last = lists.find(({ id }) => id === lastList);
		if (last && (!own || !last.army || last.army === own)) {
			return { list: last.id };
		}
		return own && armies.includes(own) ? { army: own } : undefined;
	});
	const choose = (chosen: Source) => {
		setSource(chosen);
		onChangeSource?.(chosen);
	};
	const army = source && "army" in source ? source.army : undefined;
	const stored =
		source && "list" in source
			? lists.find(({ id }) => id === source.list)
			: undefined;
	const matched = useMatchedList(stored);
	const [type, setType] = useState(attack.attackType);
	const battle = useMemo(
		() =>
			army
				? getRankedBattle(attack, units, army, type)
				: matched
					? getListBattle(attack, matched.detachments, type)
					: null,
		[attack, units, army, matched, type],
	);
	const candidates = useMemo(
		(): RankedCandidate[] =>
			army
				? getCandidates(units, army).map((candidate) => ({ candidate, army }))
				: matched
					? getListCandidates(
							matched.list.units.map(({ unit }) => unit),
							units,
						).map((candidate) => ({ candidate }))
					: [],
		[units, army, matched],
	);
	const saved = useSavedAttacks(battle, army);
	const shown = army ?? (stored ? `list ${stored.id}` : "");
	const { ranked, total, done, isFailed } = useRanking(
		battle,
		shown,
		candidates,
		saved,
	);
	const loading = stored
		? "Trying every unit of the list…"
		: "Trying the weapons of every unit…";
	const notes = ranked
		? [
				describeLeftOut(ranked, Boolean(stored)),
				matched && matched.list.missing.length > 0
					? `Not found: ${matched.list.missing.join(", ")}`
					: "",
			].filter(Boolean)
		: [];

	return (
		<>
			<div className="space-y-3 border-b px-4 py-3 sm:px-5 sm:py-4">
				<div className="flex items-start justify-between gap-2">
					<div className="space-y-1">
						<DialogTitle className="leading-tight text-balance">
							Best attackers against {target}
						</DialogTitle>
						<DialogDescription>
							Sorted by the points needed to destroy it on average
						</DialogDescription>
					</div>
					<DialogClose asChild>
						<Button
							variant="ghost"
							size="icon"
							aria-label="Close"
							className="-mt-1.5 -mr-2"
						>
							<X />
						</Button>
					</DialogClose>
				</div>
				{/* Each is on a line of its own on phones. */}
				<div className="flex gap-2 max-sm:flex-col">
					<OptionMenu
						placeholder={
							lists.length > 0 ? "Search lists and armies" : "Search armies"
						}
						groups={[
							...(lists.length > 0
								? [
										{
											title: "Lists",
											options: lists.map((list, index) => ({
												label: list.name,
												// A list can have the name of an army, or of another list.
												value: `list ${index}`,
												detail: formatCount(list.size, "unit"),
												isSelected: list.id === stored?.id,
												onSelect: () => choose({ list: list.id }),
											})),
										},
									]
								: []),
							{
								title: lists.length > 0 ? "Armies" : undefined,
								options: armies.map((name) => ({
									label: name,
									isSelected: name === army,
									onSelect: () => choose({ army: name }),
								})),
							},
						]}
					>
						<Button
							variant="secondary"
							aria-label={
								stored
									? `List: ${stored.name}`
									: army
										? `Army: ${army}`
										: undefined
							}
							className="min-w-0 justify-between sm:flex-1"
						>
							<span className="truncate">
								{stored?.name ??
									army ??
									(lists.length > 0
										? "Choose an army or a list"
										: "Choose an army")}
							</span>
							{stored && (
								<span className="ml-auto font-normal text-muted-foreground">
									{formatCount(stored.size, "unit")}
								</span>
							)}
							<ChevronsUpDown className="text-muted-foreground" />
						</Button>
					</OptionMenu>
					<Choice
						label="Type of attack"
						options={[
							{ value: "ranged", label: ATTACK_TYPES.ranged },
							{ value: "melee", label: ATTACK_TYPES.melee },
						]}
						value={type}
						onChange={setType}
						className="sm:flex-1"
					/>
				</div>
			</div>
			{!battle && stored ? (
				<Loading text={loading} done={0} total={0} />
			) : !battle ? (
				<Message>
					{lists.length > 0
						? "Choose the army or the list that attacks."
						: "Choose the army that attacks."}
				</Message>
			) : isFailed ? (
				<Message>The units couldn't be compared.</Message>
			) : !ranked ? (
				<Loading text={loading} done={done} total={total} />
			) : ranked.rankings.length === 0 ? (
				<Message>
					{`None of these units can hurt it by ${ATTACK_TYPES[type].toLowerCase()}.`}
				</Message>
			) : (
				<div
					// Another list starts at its top.
					key={`${shown} ${type}`}
					// What only screen readers read is positioned, and scrolls with the rows this way.
					className="relative min-h-0 flex-1 overflow-y-auto"
				>
					<ColumnNames />
					<ol className="px-2">
						{ranked.rankings.map((ranking, index) => {
							const own = saved.find(
								({ saved: { id } }) => id === ranking.saved,
							);
							return (
								<li
									// Units of a list can be of the same datasheets, and the list stays as it is while it's shown.
									// biome-ignore lint/suspicious/noArrayIndexKey: the place is what tells them apart
									key={index}
								>
									<RankedUnit
										ranking={ranking}
										savedName={own?.saved.name}
										best={ranked.rankings[0]?.needed ?? null}
										onChoose={() =>
											own
												? onChoose(own.attack, own.saved)
												: onChoose({ ...battle, attacker: ranking.unit })
										}
									/>
								</li>
							);
						})}
					</ol>
					{notes.length > 0 ? (
						<p className="px-4 pt-3 pb-5 text-sm text-muted-foreground sm:px-5">
							{notes.map((note) => (
								<span key={note} className="block">
									{note}
								</span>
							))}
						</p>
					) : (
						<div className="h-3" />
					)}
				</div>
			)}
		</>
	);
}

/** Says which units aren't in the list. Those of an army leave out characters on their own, but not those of a list. */
function describeLeftOut(
	{ harmless, failed }: RankedArmy,
	isList: boolean,
): string {
	const left = [
		isList ? "" : "characters on their own",
		harmless > 0 ? `${formatCount(harmless, "unit")} that can't hurt it` : "",
		failed > 0 ? `${formatCount(failed, "unit")} that can't be simulated` : "",
	].filter(Boolean);
	return left.length > 0 ? `Not listed: ${left.join(", ")}` : "";
}

/** The columns of the list, with shorter names for phones. */
const COLUMNS = [
	{ label: "Points", short: "Pts", title: "What the unit costs" },
	{
		label: "Destroyed",
		short: "Destr.",
		title: "The chance to destroy the target with one attack",
	},
	{
		label: "Needed",
		short: "Needed",
		title: "The points of such units that it takes to destroy the target",
	},
];
const GRID =
	"grid grid-cols-[minmax(0,1fr)_2.25rem_2.75rem_3.25rem] gap-x-3 px-2 sm:grid-cols-[minmax(0,1fr)_4rem_5rem_5rem] sm:gap-x-4 sm:px-3";

function ColumnNames() {
	return (
		<div
			// Each row says what its numbers are.
			aria-hidden
			className="sticky top-0 z-10 border-b bg-card px-2 py-2 text-xs text-muted-foreground sm:text-sm"
		>
			<div className={GRID}>
				<span>Unit</span>
				{COLUMNS.map(({ label, short, title }) => (
					<span key={label} title={title} className="text-right">
						<span className="sm:hidden">{short}</span>
						<span className="max-sm:hidden">{label}</span>
					</span>
				))}
			</div>
		</div>
	);
}

interface RankedUnitProps {
	ranking: Ranking;
	/** What the player saved it as, if it's a saved attacker. */
	savedName?: string;
	/** The fewest points that any unit needs, which come first. */
	best: number | null;
	onChoose: () => void;
}

/**
 * A unit, alone or with a character, with its weapons and numbers. A bar below shows how it compares with the first
 * one, which it fills. Pressing it makes it the attacker.
 */
function RankedUnit({
	ranking: { unit, weapons, points, needed, destroyed },
	savedName,
	best,
	onChoose,
}: RankedUnitProps) {
	return (
		<button
			type="button"
			onClick={onChoose}
			className={`${GRID} w-full items-baseline rounded-lg py-2.5 text-left transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset`}
		>
			<span className="leading-tight font-medium wrap-break-word">
				{savedName !== undefined && (
					<span title="Saved attacker">
						<Bookmark className="mr-1.5 inline size-3.5 fill-current align-[-0.125em] text-primary" />
						<span className="sr-only">Saved: </span>
					</span>
				)}
				{savedName ?? getUnitName(unit)}
			</span>
			{/* On phones, the weapons go below the numbers too. */}
			<span className="col-span-full row-start-2 mt-1 text-sm leading-snug text-muted-foreground sm:col-span-1">
				<ItemList items={weapons} />
			</span>
			<Value label="points">{points === null ? NO_VALUE : `${points}`}</Value>
			<Value label="to destroy the target">{formatChance(destroyed)}</Value>
			<Value label="points needed" isMain>
				{needed === null ? NO_VALUE : formatPoints(needed)}
			</Value>
			{needed !== null && best !== null && (
				<span
					aria-hidden
					className="col-span-full row-start-3 mt-2 h-0.75 overflow-hidden rounded-full bg-foreground/5"
				>
					<span
						style={{ width: `${(best / needed) * 100}%` }}
						className="block h-full rounded-full bg-primary"
					/>
				</span>
			)}
		</button>
	);
}

/** Points are whole numbers. Of very many, only the size matters, such as "1.2m". */
function formatPoints(points: number): string {
	return points < 100_000
		? Math.round(points).toLocaleString("en-GB")
		: points.toLocaleString("en-GB", { notation: "compact" });
}

interface ValueProps {
	/** What it is, for screen readers. */
	label: string;
	/** Whether the list is sorted by it. */
	isMain?: boolean;
	children: string;
}

function Value({ label, isMain, children }: ValueProps) {
	return (
		<span
			className={`text-right text-sm sm:text-base ${isMain ? "font-medium" : "text-muted-foreground"}`}
		>
			{children}
			<span className="sr-only"> {label}</span>
		</span>
	);
}

interface LoadingProps {
	/** What's being done. */
	text: string;
	done: number;
	total: number;
}

/** How far the units are compared, in the place of the list. */
function Loading({ text, done, total }: LoadingProps) {
	return (
		<div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-sm text-muted-foreground">
			<p>{text}</p>
			<progress value={done} max={total} className="sr-only" />
			<span
				aria-hidden
				className="h-1 w-48 overflow-hidden rounded-full bg-muted"
			>
				<span
					style={{ transform: `scaleX(${total > 0 ? done / total : 0})` }}
					className="block h-full origin-left bg-primary transition-transform duration-200 motion-reduce:transition-none"
				/>
			</span>
		</div>
	);
}

function Message({ children }: { children: ReactNode }) {
	return (
		<p className="flex flex-1 items-center justify-center p-6 text-center text-muted-foreground">
			{children}
		</p>
	);
}
