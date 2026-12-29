"use client";

import { ArrowLeftRight, ChevronsUpDown, Import, X } from "lucide-react";
import {
	Fragment,
	type RefObject,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { MAX_ATTACKERS } from "@/battle/attackers";
import { ATTACK_TYPES } from "@/battle/describe";
import {
	countPicked,
	formatDestroyed,
	getBestMatchups,
	getMatchedAttacker,
	getMatchedCharacter,
	getMatchupBattle,
	getPairings,
	joinPicked,
	type Measure,
	type Pairing,
	type Picked,
	pick,
} from "@/battle/matchups";
import type { MatchupsResponse } from "@/battle/matchups-worker";
import { formatCount } from "@/battle/outcome";
import { getPoints } from "@/battle/points";
import {
	getListCandidates,
	groupListed,
	type ListCandidate,
	type ListedUnit,
} from "@/battle/ranking";
import type { Battle, BattleUnit, Side } from "@/battle/types";
import { getUnitName } from "@/battle/unit";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogDescription,
	DialogTitle,
} from "@/components/ui/dialog";
import { OptionMenu } from "@/components/ui/option-menu";
import { Choice } from "@/components/ui/toggle";
import { useCatalogue } from "@/hooks/catalogue";
import {
	type MatchedList,
	useImportedLists,
	useMatchedList,
} from "@/hooks/imported-lists";
import { useMatchups } from "@/hooks/matchups";
import { cn } from "@/lib/utils";
import { describeDifferences } from "@/lists/describe";
import type { StoredList } from "@/lists/stored";
import type { AttackType } from "@/simulation/types";
import {
	ComparisonContent,
	Loading,
	Message,
	useWhileOpen,
} from "./comparison";
import { ImportList } from "./import-list";
import { JointAttack, PickButton, type PickButtonProps } from "./joint-attack";
import { SideIcon } from "./unit-header";

/** How many units are listed on each card. */
const LISTED = 3;

const LOADING = "Playing out every fight…";

const NO_CANDIDATES: ListCandidate[] = [];

/** What the cards list, by the side that they're for. */
const CARDS: { value: Side; label: string }[] = [
	{ value: "defender", label: "Best attackers" },
	{ value: "attacker", label: "Best targets" },
];

const DESCRIPTIONS: Record<Side, string> = {
	defender:
		"Each unit of the defending list, with the units of the attacking list that do the most to it",
	attacker:
		"Each unit of the attacking list, with the units of the defending list that it does the most to",
};

const MEASURES: { value: Measure; label: string }[] = [
	{ value: "share", label: "Wounds" },
	{ value: "points", label: "Points" },
];

/** What the pickers of the lists are for. */
const PICKER_LABELS: Record<Side, string> = {
	attacker: "Attacking list",
	defender: "Defending list",
};

/** Puts a button at the end of the first row on small screens. */
const CORNER_BUTTON =
	"max-lg:col-start-2 max-lg:row-start-1 max-lg:justify-self-end";

/** The ids of the lists that the player chose. A side that they chose none for has the newest of the others. */
type Sides = Partial<Record<Side, string>>;

/** What the player chose, which the window opens with again. */
interface View {
	sides: Sides;
	/** The side whose units have a card each. */
	cards: Side;
	type: AttackType;
	/** What the numbers are on the cards of each side. */
	measures: Record<Side, Measure>;
	/** The units that the player picked to attack together, and of which lists. */
	picked: (Picked & { lists: string }) | null;
}

/** How far the player scrolled down, and in what. */
interface Place {
	about: string;
	top: number;
}

interface MatchupsProps {
	/** The id of the list that the player compares with another one, or null while they don't. */
	list: string | null;
	/**
	 * Opens the fight of a unit against one of the other list, or of several units against the same one. The window makes
	 * way for it, until the player goes back.
	 */
	onChoose: (fight: Battle) => void;
	onClose: () => void;
	/** Puts the focus back where it belongs once it closes, since no button of its own opened it. */
	onCloseAutoFocus: (event: Event) => void;
}

/**
 * Shows each unit of a list with the units of another list that do the most to it, or that it does the most to. Any of
 * them opens as a fight, and so do several that the player picked to attack the same target. It opens again the way that
 * the player left it, so that they can look at one fight after the other.
 */
export function Matchups({
	list,
	onChoose,
	onClose,
	onCloseAutoFocus,
}: MatchupsProps) {
	const isOpen = list !== null;
	const shown = useWhileOpen(list, isOpen);
	const [view, setView] = useState<View>({
		sides: {},
		cards: "defender",
		type: "ranged",
		// Nearly every unit destroys the largest share of the weakest target, so points say more about the best ones.
		measures: { defender: "share", attacker: "points" },
		picked: null,
	});
	const place = useRef<Place>({ about: "", top: 0 });

	return (
		<Dialog
			isPageStep
			open={isOpen}
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			{shown !== null && (
				<ComparisonContent
					onCloseAutoFocus={onCloseAutoFocus}
					// All of the screen on phones, where the names of the lists and of the units need the room.
					className="max-sm:h-dvh max-sm:max-w-none max-sm:rounded-none max-sm:border-0 sm:h-[min(64rem,100dvh-2.5rem)] sm:max-w-[min(96rem,100%-2.5rem)]"
				>
					<ComparedLists
						key={shown}
						list={shown}
						view={view}
						onChangeView={setView}
						place={place}
						onChoose={onChoose}
					/>
				</ComparisonContent>
			)}
		</Dialog>
	);
}

interface ComparedListsProps {
	list: string;
	view: View;
	onChangeView: (view: View) => void;
	place: RefObject<Place>;
	onChoose: (fight: Battle) => void;
}

function ComparedLists({
	list,
	view,
	onChangeView,
	place,
	onChoose,
}: ComparedListsProps) {
	const { data: catalogue } = useCatalogue();
	const { lists, shared } = useImportedLists();
	// The list attacks at first, unless it's one of the two that the player compared the last time.
	const [sides, setSides] = useState(
		(): Sides =>
			Object.values(view.sides).includes(list)
				? view.sides
				: { attacker: list },
	);
	const { cards, type, measures } = view;
	const attacking =
		lists.find(({ id }) => id === sides.attacker) ??
		lists.find(({ id }) => id !== sides.defender);
	const defending =
		lists.find(({ id }) => id === sides.defender) ??
		lists.find((other) => other !== attacking);
	const attackers = useMatchedList(attacking);
	const defenders = useMatchedList(defending);
	/** The side that the player imports a list for, while they do. */
	const [importing, setImporting] = useState<Side | null>(null);

	const changeSides = (changed: Sides) => {
		setSides(changed);
		onChangeView({ ...view, sides: changed });
	};
	const swap = () =>
		changeSides({ attacker: defending?.id, defender: attacking?.id });
	/** Puts a list on a side. If it's on the other side too, it plays against itself. */
	const put = (side: Side, id: string) =>
		changeSides({
			attacker: attacking?.id,
			defender: defending?.id,
			[side]: id,
		});
	/** Puts the list that the player chose on a side. One that's on the other side swaps with the one that's there. */
	const choose = (side: Side, id: string) => {
		const other = side === "attacker" ? defending : attacking;
		if (id === other?.id) swap();
		else put(side, id);
	};

	const units = useMemo(() => {
		if (!catalogue || !attackers || !defenders) return null;
		const candidates = getListCandidates(getUnits(attackers), catalogue.units);
		const targets = groupListed(getUnits(defenders));
		return {
			candidates,
			targets,
			differences: {
				attacker: describeDifferences(candidates.map(({ unit }) => unit)),
				defender: describeDifferences(targets.map(({ unit }) => unit)),
			},
		};
	}, [catalogue, attackers, defenders]);
	const detachments = useMemo(
		() => ({
			attacker: attackers?.detachments ?? [],
			defender: defenders?.detachments ?? [],
		}),
		[attackers, defenders],
	);
	const battles = useMemo(
		() =>
			(units?.targets ?? []).map(({ unit }) =>
				getMatchupBattle(unit, detachments, type),
			),
		[units, detachments, type],
	);
	const compared = `${attacking?.id} ${defending?.id}`;
	const about = `${compared} ${type}`;
	const { targets, total, done, isFailed } = useMatchups(
		about,
		battles,
		units?.candidates ?? NO_CANDIDATES,
	);
	/** What the cards are about, which the player scrolls down in. */
	const cardsAbout = `${about} ${cards}`;
	const picked = view.picked?.lists === compared ? view.picked : null;
	const joint = useMemo(() => {
		const target = picked && units?.targets[picked.target]?.unit;
		return target
			? joinPicked(
					getMatchupBattle(target, detachments, "ranged"),
					units.candidates,
					picked.units,
				)
			: null;
	}, [units, detachments, picked]);

	return (
		<>
			{/* Two columns on small screens, with the buttons above the second one, and one row on large ones. */}
			<div className="grid grid-cols-[1fr_1fr] items-center gap-2 border-b px-4 py-3 max-[22rem]:gap-x-1 sm:gap-x-3 sm:px-5 lg:flex xl:gap-x-4">
				<DialogTitle className="sr-only leading-tight xl:not-sr-only">
					Matchups
				</DialogTitle>
				<DialogDescription className="sr-only">
					{DESCRIPTIONS[cards]}
				</DialogDescription>
				<Choice
					label="What the cards list"
					options={CARDS}
					value={cards}
					onChange={(changed) => onChangeView({ ...view, cards: changed })}
					// Up to the buttons at the end of the row on phones, and as wide as its longer label needs on large screens.
					className="h-9 max-lg:col-start-1 max-lg:row-start-1 max-sm:col-end-3 max-sm:mr-19 max-[22rem]:mr-17 max-[22rem]:*:px-1 lg:w-58 lg:shrink-0"
				/>
				<div className="contents lg:flex lg:min-w-0 lg:flex-1 lg:gap-1">
					<ListPicker
						side="attacker"
						lists={lists}
						chosen={attacking}
						onChoose={(id) => choose("attacker", id)}
						onImport={() => setImporting("attacker")}
					/>
					<Button
						variant="ghost"
						size="icon"
						title="Swap the lists"
						aria-label="Swap the lists"
						disabled={!defending}
						onClick={swap}
						className={cn(CORNER_BUTTON, "text-muted-foreground max-lg:mr-8")}
					>
						<ArrowLeftRight />
					</Button>
					<ListPicker
						side="defender"
						lists={lists}
						chosen={defending}
						onChoose={(id) => choose("defender", id)}
						onImport={() => setImporting("defender")}
					/>
				</div>
				<div className="contents lg:ml-auto lg:flex lg:gap-2">
					<Choice
						label="Type of attack"
						options={[
							{ value: "ranged", label: ATTACK_TYPES.ranged },
							{ value: "melee", label: ATTACK_TYPES.melee },
						]}
						value={type}
						onChange={(changed) => onChangeView({ ...view, type: changed })}
						className="h-9"
					/>
					<Choice
						label="What the numbers are"
						options={MEASURES}
						value={measures[cards]}
						onChange={(changed) =>
							onChangeView({
								...view,
								measures: { ...measures, [cards]: changed },
							})
						}
						className="h-9"
					/>
				</div>
				<DialogClose asChild>
					<Button
						variant="ghost"
						size="icon"
						aria-label="Close"
						className={cn(CORNER_BUTTON, "-mr-2")}
					>
						<X />
					</Button>
				</DialogClose>
			</div>
			<ImportList
				isOpen={importing !== null}
				onOpenChange={(isOpen) => {
					if (!isOpen) setImporting(null);
				}}
				onImport={(imported) => put(importing ?? "defender", imported.id)}
			/>
			{!defending ? (
				<Message>
					<p>
						{attacking === shared
							? "Import your list to compare the two."
							: "Import the list that you play against."}
					</p>
					<Button variant="secondary" onClick={() => setImporting("defender")}>
						<Import />
						Import a list
					</Button>
				</Message>
			) : !units ? (
				<Loading text={LOADING} done={0} total={0} />
			) : units.candidates.length === 0 || units.targets.length === 0 ? (
				<Message>
					{`None of the units of ${(units.targets.length === 0 ? defending : attacking)?.name} were found.`}
				</Message>
			) : isFailed ? (
				<Message>The units couldn't be compared.</Message>
			) : !targets ? (
				<Loading text={LOADING} done={done} total={total} />
			) : targets.every(({ matchups }) => matchups.length === 0) ? (
				<Message>
					{`None of these units can hurt the others by ${ATTACK_TYPES[type].toLowerCase()}.`}
				</Message>
			) : (
				<Cards
					// Other cards start at their top.
					key={cardsAbout}
					side={cards}
					{...units}
					responses={targets}
					type={type}
					measure={measures[cards]}
					notes={[
						describeMissing(attacking, attackers),
						// A list that plays against itself says it once.
						defending === attacking
							? ""
							: describeMissing(defending, defenders),
					]}
					top={place.current.about === cardsAbout ? place.current.top : 0}
					onScroll={(top) => {
						place.current = { about: cardsAbout, top };
					}}
					onChoose={(target, attacker) => {
						const battle = battles[target];
						if (battle) onChoose({ ...battle, attacker });
					}}
					picked={picked}
					onPick={(pairing) => {
						const count = units.candidates[pairing.candidate]?.count ?? 1;
						const changed = pick(picked, pairing, type, count);
						onChangeView({
							...view,
							picked: changed && { ...changed, lists: compared },
						});
					}}
				/>
			)}
			{picked && joint && (
				<JointAttack
					battle={joint}
					detail={units?.differences.defender[picked.target]}
					measure={measures[cards]}
					onOpen={() => onChoose(joint)}
					onClear={() => onChangeView({ ...view, picked: null })}
				/>
			)}
		</>
	);
}

function getUnits({ list }: MatchedList) {
	return list.units.map(({ unit }) => unit);
}

/** Names the units of a list that have no datasheet, if there are any. */
function describeMissing(
	list: StoredList | undefined,
	matched: MatchedList | undefined,
): string {
	const missing = matched?.list.missing ?? [];
	return missing.length > 0
		? `Not found in ${list?.name}: ${missing.join(", ")}`
		: "";
}

interface ListPickerProps {
	side: Side;
	lists: StoredList[];
	chosen: StoredList | undefined;
	onChoose: (id: string) => void;
	onImport: () => void;
}

/** The button with the name of a list that another one can be chosen with, or imported. */
function ListPicker({
	side,
	lists,
	chosen,
	onChoose,
	onImport,
}: ListPickerProps) {
	const label = PICKER_LABELS[side];
	return (
		<OptionMenu
			placeholder="Search lists"
			groups={[
				{
					options: lists.map((list, index) => ({
						label: list.name,
						// Lists can have the same name.
						value: `list ${index}`,
						detail: formatCount(list.size, "unit"),
						isSelected: list === chosen,
						onSelect: () => onChoose(list.id),
					})),
				},
				{ options: [{ label: "Import a list", onSelect: onImport }] },
			]}
		>
			<Button
				variant="secondary"
				title={chosen?.name}
				aria-label={chosen ? `${label}: ${chosen.name}` : label}
				className="w-full min-w-0 lg:max-w-80 lg:flex-1"
			>
				<SideIcon side={side} />
				<span className="flex-1 truncate text-left">
					{chosen?.name ?? "Choose a list"}
				</span>
				<ChevronsUpDown className="text-muted-foreground" />
			</Button>
		</OptionMenu>
	);
}

interface CardsProps {
	/** The side whose units have a card each. */
	side: Side;
	candidates: (ListedUnit & ListCandidate)[];
	targets: ListedUnit[];
	/** What tells the units of each side apart from others with the same name, by their places. */
	differences: Record<Side, string[]>;
	/** What the candidates do to each target. */
	responses: MatchupsResponse[];
	type: AttackType;
	measure: Measure;
	/** What there is to say about the lists, some of which can be empty. */
	notes: string[];
	/** How far down it starts. */
	top: number;
	onScroll: (top: number) => void;
	/** Called with the place of the target, and the unit that attacks it. */
	onChoose: (target: number, attacker: BattleUnit) => void;
	picked: Picked | null;
	/** Has the unit of a pairing attack its target together with those that are picked already, or no longer. */
	onPick: (pairing: Pairing) => void;
}

/**
 * A card for each unit of a side, in the order of its list, with the units of the other side that do the most to it, or
 * that it does the most to.
 */
function Cards({
	side,
	candidates,
	targets,
	differences,
	responses,
	type,
	measure,
	notes,
	top,
	onScroll,
	onChoose,
	picked,
	onPick,
}: CardsProps) {
	const box = useRef<HTMLDivElement>(null);
	const [first] = useState(top);
	useLayoutEffect(() => {
		if (box.current) box.current.scrollTop = first;
	}, [first]);
	const pairings = useMemo(
		() => getPairings(responses.map(({ matchups }) => matchups)),
		[responses],
	);
	const mostPoints = Math.max(...pairings.map(({ points }) => points ?? 0));

	const cards = (side === "attacker" ? candidates : targets).map(
		(listed, place) => ({
			listed,
			place,
			best: getBestMatchups(
				pairings.filter(
					({ candidate, target }) =>
						place === (side === "attacker" ? candidate : target),
				),
				measure,
				LISTED,
			),
		}),
	);
	// Many attackers can't shoot, for example, so those that can't hurt anything share a note instead.
	const hasCard = ({ best }: (typeof cards)[number]) =>
		side === "defender" || best.length > 0;
	const harmless = cards.filter((card) => !hasCard(card));
	// The cards of the targets say it themselves.
	const failed =
		side === "attacker"
			? targets.filter((_, target) => responses[target]?.isFailed)
			: [];

	/** Who attacks whom in a pairing, and the unit that a card lists for it, which is the one of the other side. */
	const describePairing = (pairing: Pairing) => {
		const attacker = getMatchedAttacker(candidates, pairing);
		const defender = targets[pairing.target]?.unit;
		if (!attacker || !defender) return null;
		const own = differences.attacker[pairing.candidate];
		const other = differences.defender[pairing.target];
		const joined = getMatchedCharacter(candidates, pairing);
		return {
			attacker,
			fight: `${nameUnit(attacker, own)} against ${nameUnit(defender, other)}`,
			...(side === "defender"
				? { unit: attacker, details: [own] }
				: {
						unit: defender,
						details: [other, joined && `with ${getUnitName(joined)}`],
					}),
		};
	};

	return (
		<div
			ref={box}
			onScroll={(event) => onScroll(event.currentTarget.scrollTop)}
			// What only screen readers read is positioned, and scrolls with the cards this way.
			className="relative min-h-0 flex-1 overflow-y-auto p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5"
		>
			<ul className="grid grid-cols-[repeat(auto-fill,minmax(min(16.5rem,100%),1fr))] gap-3 2xl:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))]">
				{cards.filter(hasCard).map(({ listed, place, best }) => {
					const most = best[0] && formatDestroyed(best[0], measure);
					return (
						<li
							key={place}
							// The names of cards next to each other are as high as the highest, so that what's below them starts level.
							className="row-span-2 grid grid-rows-subgrid gap-y-0 rounded-lg bg-muted p-2"
						>
							<CardTitle {...listed} details={[differences[side][place]]} />
							{best.length === 0 ? (
								<p className="px-2 py-1.5 text-sm leading-4.5 text-muted-foreground">
									{responses[place]?.isFailed
										? "Its fights couldn't be played out."
										: "Nothing can hurt it."}
								</p>
							) : (
								<ol>
									{best.map((pairing) => {
										const { candidate, target } = pairing;
										const described = describePairing(pairing);
										if (!described) return null;
										const value = formatDestroyed(pairing, measure);
										return (
											<li key={`${candidate} ${target}`}>
												<Row
													unit={described.unit}
													details={described.details}
													value={value}
													measure={measure}
													filled={
														measure === "share"
															? pairing.share
															: (pairing.points ?? 0) / (mostPoints || 1)
													}
													isBest={value === most}
													onChoose={() => onChoose(target, described.attacker)}
													isPicking={picked?.target === target}
													pick={{
														fight: described.fight,
														count: candidates[candidate]?.count ?? 1,
														picked: countPicked(picked, pairing, type),
														isFull:
															picked?.target === target &&
															picked.units.length === MAX_ATTACKERS,
														onPick: () => onPick(pairing),
													}}
												/>
											</li>
										);
									})}
								</ol>
							)}
						</li>
					);
				})}
			</ul>
			{[
				harmless.length > 0 &&
					`Can't hurt any target by ${ATTACK_TYPES[type].toLowerCase()}: ${nameUnits(harmless.map(({ listed }) => listed))}`,
				failed.length > 0 &&
					`The fights against ${nameUnits(failed)} couldn't be played out.`,
				...notes,
			].map(
				(note) =>
					note && (
						<p key={note} className="pt-3 text-sm text-muted-foreground">
							{note}
						</p>
					),
			)}
		</div>
	);
}

/** The name of a unit with what tells it apart from others with the same name, if there are any. */
function nameUnit(unit: BattleUnit, difference = ""): string {
	return [getUnitName(unit), difference].filter(Boolean).join(", ");
}

/** The names of units, each of them once. */
function nameUnits(units: ListedUnit[]): string {
	return [...new Set(units.map(({ unit }) => getUnitName(unit)))].join(", ");
}

/** The name of a unit and what it costs, such as "3 × 80 pts" for three units that are set up the same. */
function CardTitle({ unit, count, details }: ListedUnit & UnitLabelProps) {
	const points = getPoints(unit);
	return (
		<div className="flex items-baseline justify-between gap-3 px-2 pt-2 pb-1.5">
			<h3 className="min-w-0 leading-tight font-medium">
				<UnitLabel unit={unit} details={details} />
			</h3>
			{points !== null && (
				<span className="shrink-0 text-sm text-muted-foreground">
					{count > 1 && `${count} × `}
					{points} pts
				</span>
			)}
		</div>
	);
}

interface RowProps extends UnitLabelProps {
	/** How much is destroyed, in the measure. */
	value: string;
	measure: Measure;
	/** How far its bar is filled, from 0 to 1. */
	filled: number;
	/** Whether no other row of the card has more, as far as the numbers show. Those that have less stand back. */
	isBest: boolean;
	onChoose: () => void;
	/** Whether the player picks who attacks the target together. */
	isPicking: boolean;
	/** The button that picks the attacker. */
	pick: PickButtonProps;
}

/**
 * A unit with how much it destroys, or how much of it is, and a bar of that below. Pressing it opens the fight, and the
 * button on it has the attacker attack together with others.
 */
function Row({
	unit,
	details,
	value,
	measure,
	filled,
	isBest,
	onChoose,
	isPicking,
	pick,
}: RowProps) {
	const isPicked = pick.picked > 0;
	return (
		<div
			data-picking={isPicking || undefined}
			data-picked={isPicked || undefined}
			className="group/row relative"
		>
			<button
				type="button"
				onClick={onChoose}
				className={cn(
					// The borders keep the backgrounds of rows next to each other apart.
					"block w-full rounded-md border-y border-transparent bg-clip-padding px-2 py-1.75 text-left text-sm leading-4.5 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:py-1.25",
					isPicked
						? "bg-selected text-selected-foreground group-hover/row:bg-selected-hover"
						: "group-hover/row:bg-accent",
					!isPicked &&
						!isBest &&
						"text-muted-foreground group-hover/row:text-foreground",
				)}
			>
				{/* A long name fades out below the button while it's there, or leaves room for it on touch screens, where it always is. */}
				<span className="flex items-baseline justify-between gap-3 [--fade:linear-gradient(to_left,#000_2.5rem,transparent_2.5rem_4.5rem,#000_5.75rem)] not-pointer-coarse:group-hover/row:[mask-image:var(--fade)] not-pointer-coarse:group-has-focus-visible/row:[mask-image:var(--fade)] not-pointer-coarse:group-data-picking/row:[mask-image:var(--fade)] pointer-coarse:gap-9">
					<UnitLabel unit={unit} details={details} />
					<span className="shrink-0 text-right font-medium pointer-coarse:min-w-10">
						{value}
						<span className="sr-only">
							{measure === "share" ? " of its wounds" : " points"}
						</span>
					</span>
				</span>
				<span
					aria-hidden
					className="mt-1.5 block h-0.75 overflow-hidden rounded-full bg-foreground/8"
				>
					<span
						style={{ width: `${filled * 100}%` }}
						className={cn(
							"block h-full rounded-full transition-[width,background-color] duration-200 group-hover/row:bg-primary motion-reduce:transition-none",
							isBest || isPicked ? "bg-primary" : "bg-primary/60",
						)}
					/>
				</span>
			</button>
			<PickButton {...pick} />
		</div>
	);
}

interface UnitLabelProps {
	unit: BattleUnit;
	/** What there is to add, such as what tells it apart from others with the same name. Empty ones are left out. */
	details: (string | undefined)[];
}

/**
 * The name of a unit, with its details. If there's no room for all of it, another line starts with the character that
 * joins the unit, or with a detail. The dot before the detail is outside of the label then, which cuts it off.
 */
function UnitLabel({ unit, details }: UnitLabelProps) {
	return (
		<span className="flex min-w-0 flex-wrap items-baseline gap-x-3 overflow-x-clip">
			<span className="min-w-0 wrap-break-word">
				{unit.parts.map(({ id, name }, index) =>
					index === 0 ? (
						name
					) : (
						<Fragment key={id}>
							{" "}
							<span className="inline-block">+ {name}</span>
						</Fragment>
					),
				)}
			</span>
			{details.map(
				(detail) =>
					detail && (
						<span
							key={detail}
							className="relative text-sm/[inherit] font-normal text-muted-foreground group-data-picked/row:text-current/80 before:absolute before:-left-2 before:content-['·']"
						>
							{detail}
						</span>
					),
			)}
		</span>
	);
}
