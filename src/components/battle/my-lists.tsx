"use client";

import {
	ArrowLeft,
	Check,
	ChevronRight,
	Import,
	Pencil,
	Plus,
	ScrollText,
	Share2,
	Shield,
	Swords,
	Target,
	Trash2,
	TriangleAlert,
	Trophy,
	X,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { formatCount } from "@/battle/outcome";
import { getPoints } from "@/battle/points";
import type { BattleDetachment, BattleUnit, Side } from "@/battle/types";
import { getUnitName } from "@/battle/unit";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogTitle,
	DialogTrigger,
	focusDialog,
} from "@/components/ui/dialog";
import { NameField } from "@/components/ui/name-field";
import { keepOpenForToasts, useToast } from "@/components/ui/toast";
import { useBack } from "@/hooks/back";
import { useCatalogue } from "@/hooks/catalogue";
import { useImportedLists, useMatchedList } from "@/hooks/imported-lists";
import { useShare } from "@/hooks/share";
import { cn } from "@/lib/utils";
import { describeProblems, getLoadout } from "@/lists/describe";
import type { ImportedList } from "@/lists/match";
import { getListPath, shareList } from "@/lists/share";
import { MAX_LIST_NAME_LENGTH, type StoredList } from "@/lists/stored";
import { COMPARISON_BUTTON } from "./comparison";
import { ForgetfulNote } from "./forgetful-note";
import { ImportList } from "./import-list";
import { ListCode } from "./list-code";
import { LoadoutLines } from "./loadout";
import { formatDate, keepOpenWhileRenaming } from "./saved-fights";

export interface MyListsProps {
	/** The name of the defender, which the units of a list can be ranked against, or null while there's none. */
	target: string | null;
	/** Puts a unit of a list on a side of the fight, in the detachments of the list. */
	onChoose: (
		side: Side,
		unit: BattleUnit,
		detachments: BattleDetachment[],
	) => void;
	/** Ranks the units of a list against the defender, by the id of the list. */
	onRank: (list: string) => void;
	/** Compares the units of a list with those of another one, by the id of the list. */
	onCompare: (list: string) => void;
	/** Whether players can sign in, which keeps their lists in their account. */
	canSignIn: boolean;
}

interface MyListsDialogProps extends MyListsProps {
	/** The button that opens it, unless it starts open. */
	children?: ReactNode;
	/** The id of the list that it starts open with, such as that of a link. */
	opened?: string;
	/** Called once the player chose what to do with a list, such as to close the menu that it's in. */
	onDone?: () => void;
	/** Called as it closes, for any reason. */
	onClose?: () => void;
	/** Gives the focus back once it closes, if there's no button that opened it. */
	onCloseAutoFocus?: (event: Event) => void;
}

/**
 * The lists that the player imported, with the units of the one that they chose, which they can put on either side of
 * the fight, rank against the defender, or compare with those of another list. Wider screens show the lists next to the
 * units, phones one or the other.
 */
export function MyLists({
	children,
	opened,
	onDone,
	onClose,
	onCloseAutoFocus,
	...props
}: MyListsDialogProps) {
	const [isOpen, setOpen] = useState(opened !== undefined);
	// The same list is on show when the player opens it again.
	const [chosen, setChosen] = useState(opened);
	// The window that a list opens in takes the focus once this closes, and gives it back itself.
	const isMovingOn = useRef(false);
	const changeOpen = (isOpen: boolean) => {
		setOpen(isOpen);
		if (!isOpen) onClose?.();
	};
	const done = () => {
		changeOpen(false);
		onDone?.();
	};
	const moveOn = (openList: () => void) => {
		isMovingOn.current = true;
		done();
		openList();
	};

	return (
		<Dialog open={isOpen} onOpenChange={changeOpen}>
			{children && <DialogTrigger asChild>{children}</DialogTrigger>}
			<DialogContent
				aria-describedby={undefined}
				showCloseButton={false}
				onEscapeKeyDown={keepOpenWhileRenaming}
				onInteractOutside={keepOpenForToasts}
				onOpenAutoFocus={focusDialog}
				onCloseAutoFocus={(event) => {
					if (isMovingOn.current) event.preventDefault();
					else onCloseAutoFocus?.(event);
					isMovingOn.current = false;
				}}
				className="flex h-[min(44rem,90dvh)] flex-col gap-0 overflow-hidden bg-card p-0 outline-none sm:grid sm:max-w-5xl sm:grid-cols-[18rem_minmax(0,1fr)] sm:grid-rows-[minmax(0,1fr)]"
			>
				<Lists
					target={props.target}
					canSignIn={props.canSignIn}
					chosen={chosen}
					isListFirst={opened !== undefined}
					onChooseList={setChosen}
					onChoose={(...unit) => {
						props.onChoose(...unit);
						done();
					}}
					onRank={(list) => moveOn(() => props.onRank(list))}
					onCompare={(list) => moveOn(() => props.onCompare(list))}
				/>
			</DialogContent>
		</Dialog>
	);
}

interface ListsProps extends MyListsProps {
	/** The id of the list that the player chose, if they did. Otherwise it's the newest one. */
	chosen: string | undefined;
	/** Whether phones start with the units of that list, rather than with the lists. */
	isListFirst: boolean;
	onChooseList: (id: string | undefined) => void;
}

function Lists({
	target,
	canSignIn,
	chosen,
	isListFirst,
	onChooseList,
	onChoose,
	onRank,
	onCompare,
}: ListsProps) {
	const { lists, shared, place, add, showShared, rename, remove, canChange } =
		useImportedLists();
	const list = lists.find(({ id }) => id === chosen) ?? lists[0];
	// Phones show the lists until the player opens one, which going back then leads back to.
	const [isListOpen, setListOpen] = useState(isListFirst);
	const isPhone = !matchMedia("(min-width: 40rem)").matches;
	useBack(isListOpen && isPhone, () => setListOpen(false));
	const toast = useToast();

	const open = (id: string) => {
		onChooseList(id);
		setListOpen(true);
	};
	/** Deletes a list at once, which the player can take back from the toast. The one after it is on show then. */
	const deleteList = (deleted: StoredList) => {
		const place = lists.indexOf(deleted);
		const putBack = deleted === shared ? showShared : add;
		remove(deleted.id);
		onChooseList((lists[place + 1] ?? lists[place - 1])?.id);
		setListOpen(false);
		toast({
			icon: Trash2,
			message: "Deleted",
			name: deleted.name,
			onUndo: () => {
				putBack(deleted);
				onChooseList(deleted.id);
			},
		});
	};

	return (
		<>
			<div
				className={cn(
					"flex min-h-0 flex-1 flex-col sm:border-r",
					isListOpen && "max-sm:hidden",
				)}
			>
				<div className="flex items-center justify-between gap-2 px-4 pt-4 pb-3 sm:px-5">
					<DialogTitle className="leading-tight">My lists</DialogTitle>
					<DialogClose asChild>
						<Button
							variant="ghost"
							size="icon"
							aria-label="Close"
							className="-my-1.5 -mr-2 sm:hidden"
						>
							<X />
						</Button>
					</DialogClose>
				</div>
				<div className="px-3 pb-2 sm:px-4">
					<ImportList onImport={(imported) => open(imported.id)}>
						<Button variant="secondary" className="w-full">
							<Import />
							Import a list
						</Button>
					</ImportList>
				</div>
				{lists.length > 0 ? (
					<ul className="relative min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pt-1 pb-2 sm:px-3">
						{lists.map((shown) => (
							<li key={shown.id}>
								<ListRow
									list={shown}
									isShared={shown === shared}
									isChosen={shown === list}
									onOpen={() => open(shown.id)}
								/>
							</li>
						))}
					</ul>
				) : (
					<NoLists className="sm:hidden" />
				)}
				{place === "browser" && lists.some((kept) => kept !== shared) && (
					<ForgetfulNote
						canSignIn={canSignIn}
						className="border-t px-4 py-3 sm:px-5"
					/>
				)}
			</div>
			<div
				className={cn(
					"@container flex min-h-0 flex-1 flex-col",
					!isListOpen && "max-sm:hidden",
				)}
			>
				{list ? (
					<ListUnits
						list={list}
						target={target}
						onBack={() => setListOpen(false)}
						onRename={canChange(list.id) ? rename : null}
						onDelete={canChange(list.id) ? () => deleteList(list) : null}
						onAdd={list === shared ? () => add(list) : null}
						onChoose={onChoose}
						onRank={() => onRank(list.id)}
						onCompare={() => onCompare(list.id)}
					/>
				) : (
					<>
						<DialogClose asChild>
							<Button
								variant="ghost"
								size="icon"
								aria-label="Close"
								className="mt-2.5 mr-3 self-end"
							>
								<X />
							</Button>
						</DialogClose>
						<NoLists className="pb-16" />
					</>
				)}
			</div>
		</>
	);
}

interface ListRowProps {
	list: StoredList;
	/** Whether it came with a link, and isn't kept. */
	isShared: boolean;
	/** Whether its units are on show next to the lists. */
	isChosen: boolean;
	onOpen: () => void;
}

/** A list with its army, its size and when it was imported. On phones, it opens the units. */
function ListRow({ list, isShared, isChosen, onOpen }: ListRowProps) {
	const row = useRef<HTMLButtonElement>(null);
	// One that opened without a press on it, such as a list that the player imported again, can be out of sight.
	useEffect(() => {
		if (isChosen) row.current?.scrollIntoView({ block: "nearest" });
	}, [isChosen]);

	return (
		<button
			ref={row}
			type="button"
			aria-current={isChosen || undefined}
			onClick={onOpen}
			className={cn(
				"flex w-full scroll-my-2 items-center gap-2 rounded-lg px-3 py-2.5 text-left transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
				isChosen &&
					"sm:bg-selected sm:text-selected-foreground sm:hover:bg-selected-hover",
			)}
		>
			<span className="min-w-0 flex-1">
				<span className="block leading-tight font-medium wrap-break-word">
					{list.name}
				</span>
				<span
					className={cn(
						"mt-1 block text-sm leading-tight text-muted-foreground",
						isChosen && "sm:text-selected-foreground/80",
					)}
				>
					{[
						list.army,
						formatCount(list.size, "unit"),
						isShared ? "From a link" : formatDate(new Date(list.importedAt)),
					]
						.filter(Boolean)
						.join(" · ")}
				</span>
			</span>
			<ChevronRight className="size-4 shrink-0 text-muted-foreground sm:hidden" />
		</button>
	);
}

interface ListUnitsProps extends ListHeaderProps {
	target: string | null;
	/** Puts a list that came with a link among the player's own, or null if it's one of those already. */
	onAdd: (() => void) | null;
	onChoose: MyListsProps["onChoose"];
	onRank: () => void;
	onCompare: () => void;
}

/**
 * The units of a list, each of which can attack or defend, below the buttons that rank them against the defender and
 * compare them with those of another list.
 */
function ListUnits({
	target,
	onAdd,
	onChoose,
	onRank,
	onCompare,
	...header
}: ListUnitsProps) {
	const { list } = header;
	// The full profiles say which wargear changes no fight, which lists can name without a problem.
	const found = useMatchedList(list);
	const army = found
		? [found.list.army, ...found.detachments.map(({ name }) => name)]
				.filter(Boolean)
				.join(" · ")
		: list.army;

	return (
		<>
			<ListHeader
				{...header}
				about={[army, formatCount(list.size, "unit")]
					.filter(Boolean)
					.join(" · ")}
				found={found?.list}
			/>
			<div
				// Another list starts at its top.
				key={list.id}
				// What only screen readers read is positioned, and would make the dialog itself scroll if it weren't in here.
				className="relative min-h-0 flex-1 overflow-y-auto p-3 sm:p-4"
			>
				{!found ? (
					<p className="p-6 text-center text-muted-foreground">
						Loading units…
					</p>
				) : (
					<>
						{found.list.units.length > 0 && (
							// Even a single column is set, or it would grow as wide as a long name.
							<div
								className={cn(
									"mb-3 grid grid-cols-1 gap-2",
									target && "@2xl:grid-cols-2",
								)}
							>
								{target && (
									<button
										type="button"
										onClick={onRank}
										className={COMPARISON_BUTTON}
									>
										<Trophy className="size-4 shrink-0 text-primary" />
										<span className="min-w-0 truncate">
											Best against {target}
										</span>
										<ChevronRight className="ml-auto size-4 shrink-0 text-muted-foreground" />
									</button>
								)}
								<button
									type="button"
									onClick={onCompare}
									className={COMPARISON_BUTTON}
								>
									<Target className="size-4 shrink-0 text-primary" />
									Against another list
									<ChevronRight className="ml-auto size-4 shrink-0 text-muted-foreground" />
								</button>
							</div>
						)}
						<ul className="grid grid-cols-1 gap-2 @2xl:grid-cols-2">
							{found.list.units.map(({ unit, problems }, index) => (
								<li
									// Units of a list can be of the same datasheets, and a list stays as it is.
									// biome-ignore lint/suspicious/noArrayIndexKey: the place is what tells them apart
									key={index}
								>
									<ListUnit
										unit={unit}
										problems={describeProblems(problems)}
										onChoose={(side) => onChoose(side, unit, found.detachments)}
									/>
								</li>
							))}
						</ul>
						{found.list.missing.length > 0 && (
							<p className="mt-3 flex gap-1.5 px-1 text-sm text-muted-foreground">
								<TriangleAlert className="mt-[0.2em] size-3.5 shrink-0 opacity-70" />
								<span>Not found: {found.list.missing.join(", ")}</span>
							</p>
						)}
					</>
				)}
			</div>
			{/* At the end, so that nothing moves once it's gone. */}
			{onAdd && (
				<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-4 py-3 sm:px-5">
					<p className="text-sm text-muted-foreground">
						Only here until you close the page.
					</p>
					<Button onClick={onAdd} className="max-sm:w-full">
						<Plus />
						Add to my lists
					</Button>
				</div>
			)}
		</>
	);
}

interface ListHeaderProps {
	list: StoredList;
	/** Takes phones back to the lists. */
	onBack: () => void;
	/** Gives a list another name, or null if this one can't be changed now. */
	onRename: ((id: string, name: string) => void) | null;
	/** Deletes the list, or null if it can't be changed now. */
	onDelete: (() => void) | null;
}

/** The name of a list, which the player can type another one over, with what the list is for. */
function ListHeader({
	list,
	about,
	found,
	onBack,
	onRename,
	onDelete,
}: ListHeaderProps & {
	/** The army, the detachments and the size of the list. */
	about: string;
	/** What the names of the list are in the catalogue, once that's known. */
	found: ImportedList | undefined;
}) {
	const { data: catalogue } = useCatalogue();
	/** Makes the address of a link to the list, which has all of it. */
	const getPath =
		catalogue && found
			? () => getListPath(shareList(list, found, catalogue))
			: null;
	/** The list that the player is renaming, with the name that they're typing. */
	const [renaming, setRenaming] = useState<{ id: string; name: string }>();
	/** Whether renaming hasn't ended yet, so that the name losing the focus as it ends doesn't end it again. */
	const isRenaming = useRef(false);
	const renameButton = useRef<HTMLButtonElement>(null);
	/** Whether the rename button gets the focus back once it's there again, after the player used the keys. */
	const [isFocusing, setFocusing] = useState(false);
	const isTyping = renaming?.id === list.id;

	useEffect(() => {
		if (!isFocusing) return;
		renameButton.current?.focus();
		setFocusing(false);
	}, [isFocusing]);

	/** Keeps the name that the player typed, unless they cancel. */
	function stopRenaming({
		isKept,
		isKeyboard,
	}: {
		isKept: boolean;
		isKeyboard: boolean;
	}) {
		if (!renaming || !isRenaming.current) return;
		isRenaming.current = false;
		if (isKept) onRename?.(renaming.id, renaming.name);
		setRenaming(undefined);
		if (isKeyboard) setFocusing(true);
	}

	return (
		<div className="border-b px-4 pt-4 pb-3 sm:px-5 sm:py-4">
			<div className="flex flex-wrap items-start gap-x-1 gap-y-3">
				<div className={cn(NAME_LINE, "-ml-2 sm:hidden")}>
					<Button
						variant="ghost"
						size="icon"
						aria-label="Back to my lists"
						onClick={onBack}
					>
						<ArrowLeft />
					</Button>
				</div>
				{renaming && isTyping ? (
					// The field takes the place of the name without moving what's below it.
					<form
						data-renaming
						onSubmit={(event) => {
							event.preventDefault();
							stopRenaming({ isKept: true, isKeyboard: true });
						}}
						// Its buttons take the place of those of the list while the player types, so that the cross next to the tick
						// takes back the name rather than closing the window.
						className={cn(NAME_LINE, NAME_PLACE, "-mr-2")}
					>
						<NameField
							value={renaming.name}
							maxLength={MAX_LIST_NAME_LENGTH}
							onChange={(name) => setRenaming({ id: list.id, name })}
							onBlur={() => stopRenaming({ isKept: true, isKeyboard: false })}
							onCancel={() => stopRenaming({ isKept: false, isKeyboard: true })}
							className="-ml-2 text-xl font-semibold pointer-coarse:text-xl"
						/>
						{/* The name keeps the focus while they're pressed, since losing it would keep the name before the click. */}
						<Button
							type="submit"
							variant="ghost"
							size="icon"
							title="Keep this name"
							aria-label="Keep this name"
							onMouseDown={(event) => event.preventDefault()}
						>
							<Check />
						</Button>
						<Button
							type="button"
							variant="ghost"
							size="icon"
							title="Keep the old name"
							aria-label="Keep the old name"
							onMouseDown={(event) => event.preventDefault()}
							onClick={() => stopRenaming({ isKept: false, isKeyboard: true })}
						>
							<X />
						</Button>
					</form>
				) : (
					<h3
						className={cn(
							NAME_PLACE,
							"text-xl leading-tight font-semibold wrap-break-word",
						)}
					>
						{list.name}
					</h3>
				)}
				{!isTyping && (
					<div className={cn(NAME_LINE, "-mr-2 ml-auto")}>
						{/* The tick is about one list. */}
						<ShareListButton key={list.id} name={list.name} getPath={getPath} />
						<ListCode name={list.name} getPath={getPath} />
						{onRename && (
							<Button
								ref={renameButton}
								variant="ghost"
								size="icon"
								title="Rename"
								aria-label={`Rename ${list.name}`}
								onClick={() => {
									isRenaming.current = true;
									setRenaming({ id: list.id, name: list.name });
								}}
							>
								<Pencil />
							</Button>
						)}
						{onDelete && (
							<Button
								variant="ghost"
								size="icon"
								title="Delete the list"
								aria-label={`Delete ${list.name}`}
								onClick={onDelete}
							>
								<Trash2 />
							</Button>
						)}
						<DialogClose asChild>
							<Button variant="ghost" size="icon" aria-label="Close">
								<X />
							</Button>
						</DialogClose>
					</div>
				)}
			</div>
			{/* Below the buttons too, so that it stays as it is while they make way for renaming. */}
			<p className="mt-1 text-sm text-muted-foreground">{about}</p>
		</div>
	);
}

interface ShareListButtonProps {
	/** What the list is called. */
	name: string;
	/** Makes the address of the link to the list, or null until its names have been looked up. */
	getPath: (() => string) | null;
}

/** Shares a link to a list. */
function ShareListButton({ name, getPath }: ShareListButtonProps) {
	const { isCopied, share } = useShare();

	return (
		<Button
			variant="ghost"
			size="icon"
			title="Share"
			aria-label={`Share ${name}`}
			disabled={!getPath}
			onClick={() => {
				if (!getPath) return;
				void share({ title: name, what: "this list", path: getPath() });
			}}
		>
			{isCopied ? <Check /> : <Share2 />}
			<span aria-live="polite" className="sr-only">
				{isCopied && "Link copied"}
			</span>
		</Button>
	);
}

/**
 * As high as the first line of a list's name, with what's in it in the middle. Its buttons reach over it, so that they
 * line up with the name, and so does the field that the player types another name in.
 */
const NAME_LINE = "flex h-[1lh] items-center gap-1 text-xl leading-tight";

/**
 * Where the name is, or the field that takes its place: next to the buttons, or below them where they leave no room for
 * it, which is on phones and in a narrow column.
 */
const NAME_PLACE =
	"min-w-0 flex-1 max-sm:order-last max-sm:basis-full @max-sm:order-last @max-sm:basis-full";

/** Its buttons are white on the grey of the card on light pages, where those of the card's own grey wouldn't show. */
const SIDE_BUTTON = "light:bg-background light:hover:bg-card";

interface ListUnitProps {
	unit: BattleUnit;
	/** What the list has that the unit couldn't be set up with, or nothing. */
	problems: string;
	onChoose: (side: Side) => void;
}

function ListUnit({ unit, problems, onChoose }: ListUnitProps) {
	const name = getUnitName(unit);
	return (
		<div className="flex h-full flex-col rounded-lg bg-muted p-3">
			<div className="flex items-baseline justify-between gap-4">
				<span className="min-w-0 leading-tight font-medium wrap-break-word">
					{name}
				</span>
				<span className="text-sm text-muted-foreground">{getPoints(unit)}</span>
			</div>
			<LoadoutLines loadout={getLoadout(unit)} problems={problems} />
			{/* Below everything else, so that the buttons of cards next to each other line up. */}
			<div className="mt-auto flex gap-2 pt-3">
				<Button
					variant="secondary"
					size="sm"
					aria-label={`Attack with ${name}`}
					onClick={() => onChoose("attacker")}
					className={SIDE_BUTTON}
				>
					<Swords />
					Attack
				</Button>
				<Button
					variant="secondary"
					size="sm"
					aria-label={`Defend with ${name}`}
					onClick={() => onChoose("defender")}
					className={SIDE_BUTTON}
				>
					<Shield />
					Defend
				</Button>
			</div>
		</div>
	);
}

/** What's there while the player hasn't imported a list. */
function NoLists({ className }: { className?: string }) {
	return (
		<div
			className={cn(
				"flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center",
				className,
			)}
		>
			<ScrollText className="mb-1 size-8 text-muted-foreground" />
			<p className="font-medium">No lists yet</p>
			<p className="max-w-xs text-sm text-pretty text-muted-foreground">
				Import one from the Warhammer 40,000 app, New Recruit, ListForge,
				BattleScribe or Yellowscribe, and pick its units here.
			</p>
		</div>
	);
}
