"use client";

import {
	Bookmark,
	BookmarkCheck,
	BookmarkPlus,
	Check,
	LoaderCircle,
	Pencil,
	Save,
	Trash2,
} from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { SavedFight, SavedKind } from "@/battle/saved";
import type { SharedFight } from "@/battle/share";
import type { Side } from "@/battle/types";
import { SignInButtons } from "@/components/sign-in-buttons";
import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { RowButton } from "@/components/ui/row-button";
import { useOnline } from "@/hooks/online";
import {
	type SaveResult,
	type ShownFight,
	saveAfterSignIn,
	useSavedFights,
} from "@/hooks/saved-fights";
import {
	MAX_BROWSER_FIGHTS,
	MAX_NAME_LENGTH,
	MAX_SAVED_FIGHTS,
} from "@/lib/saved-fights";
import type { Provider } from "@/lib/sign-in";
import { cn } from "@/lib/utils";

/** Why the fight wasn't saved or opened. */
type Notice = "full" | "failed" | "offline" | "broken";

/** What a saved fight only goes through once the player presses the same button again. */
type Confirmed = "overwrite" | "delete";

export interface SavedFightsProps extends ShownFight {
	/** Whether the list is about whole fights, or about attackers or defenders, which are fights with only one side. */
	kind: SavedKind;
	/** Who fights whom, or the unit, or null if there's nothing to save. */
	name: string | null;
	/** The fight on show, the way that it's saved. Null until it can be described, once the catalogue has loaded. */
	fight: SharedFight | null;
	/** Whether saved fights can be opened, which needs the catalogue. */
	canOpen: boolean;
	providers: Provider[];
	/** Shows a saved fight. Returns false if it can't be opened anymore. */
	onOpen: (fight: SavedFight) => boolean;
	/** The name that a saved fight gets once the one on show takes its place. */
	getNewName: (fight: SavedFight) => string;
	/** Called once a saved fight is on show, to close what the list is in. */
	onOpened?: () => void;
	className?: string;
}

/** The saved fights in a menu next to the logo, on screens that have room for it. */
export function SavedFightsMenu(props: SavedFightsProps) {
	return (
		<SavedMenu {...props} align="start">
			<Button variant="ghost" size="sm">
				<Bookmark className={cn(props.shown && "fill-current")} />
				Saved fights
			</Button>
		</SavedMenu>
	);
}

/** The saved attackers or defenders in a menu next to the unit. Its bookmark is filled while the unit is one of them. */
export function SavedUnitsMenu(props: SavedFightsProps & { kind: Side }) {
	const label = `Saved ${props.kind}s`;
	return (
		<SavedMenu {...props} align="end">
			<RowButton aria-label={label} title={label}>
				<Bookmark className={cn(props.shown && "fill-current")} />
			</RowButton>
		</SavedMenu>
	);
}

/** A menu with saved fights, which closes once one of them is on show. */
function SavedMenu({
	align,
	children,
	...props
}: SavedFightsProps & {
	/** The side of the button that the menu lines up with. */
	align: "start" | "end";
	/** The button that opens it. */
	children: ReactNode;
}) {
	const [isOpen, setOpen] = useState(false);

	return (
		<Popover open={isOpen} onOpenChange={setOpen}>
			<PopoverTrigger asChild>{children}</PopoverTrigger>
			{/* The list scrolls below the button that saves, and all of it scrolls on screens too short for both. */}
			<PopoverContent
				align={align}
				collisionPadding={8}
				onEscapeKeyDown={keepOpenWhileRenaming}
				className="flex max-h-[min(36rem,var(--radix-popover-content-available-height))] w-96 max-w-[calc(100vw-1rem)] flex-col overflow-y-auto p-0"
			>
				<SavedFights {...props} onOpened={() => setOpen(false)} />
			</PopoverContent>
		</Popover>
	);
}

/** Escape in a name that the player is typing stops renaming, instead of closing what the saved fights are in. */
export function keepOpenWhileRenaming(event: KeyboardEvent) {
	const target = event.target;
	if (target instanceof Element && target.closest("[data-renaming]")) {
		event.preventDefault();
	}
}

/** Saves the fight on show, and lists the saved ones to open, overwrite, rename or delete. */
export function SavedFights({
	kind,
	name,
	fight,
	shown,
	changed,
	canOpen,
	providers,
	onOpen,
	getNewName,
	onOpened,
	className,
}: SavedFightsProps) {
	const {
		place,
		max,
		fights,
		isFailed,
		isReadOnly,
		save,
		replace,
		rename,
		remove,
	} = useSavedFights(kind);
	const [notice, setNotice] = useState<Notice | null>(null);
	const isOnline = useOnline();
	const [isSaving, setSaving] = useState(false);
	/** The fight with a button that asks to be pressed again. */
	const [confirming, setConfirming] = useState<{
		id: string;
		action: Confirmed;
	} | null>(null);
	/** The fight that the player is renaming, with the name that they're typing. */
	const [renaming, setRenaming] = useState<{ id: string; name: string }>();
	/** Whether renaming hasn't ended yet, so that the name losing the focus as it ends doesn't end it again. */
	const isRenaming = useRef(false);
	/** The rename buttons of the fights, which get the focus when the button that had it is gone. */
	const renameButtons = useRef(new Map<string, HTMLButtonElement>());
	const [focusing, setFocusing] = useState<string>();

	useEffect(() => {
		if (!focusing) return;
		renameButtons.current.get(focusing)?.focus();
		setFocusing(undefined);
	}, [focusing]);

	// Once there's a connection again, the player can save.
	useEffect(() => {
		if (isOnline) setNotice((shown) => (shown === "offline" ? null : shown));
	}, [isOnline]);

	function showResult(result: SaveResult) {
		if (result === "saved") return;
		// Only the account needs a connection.
		const isOffline = place === "account" && !navigator.onLine;
		setNotice(result === "failed" && isOffline ? "offline" : result);
	}

	function startRenaming({ id, name }: SavedFight) {
		isRenaming.current = true;
		setConfirming(null);
		setRenaming({ id, name });
	}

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
		const { id, name } = renaming;
		const saved = fights?.find((fight) => fight.id === id);
		if (isKept && saved && name.trim() !== saved.name) rename(id, name);
		setRenaming(undefined);
		if (isKeyboard) setFocusing(id);
	}

	async function saveShown() {
		if (!name || !fight) return;
		setNotice(null);
		// The player learns what they can do instead, without waiting for the answer.
		if (fights && fights.length >= max) {
			setNotice("full");
			return;
		}
		setSaving(true);
		const result = await save(name, fight);
		setSaving(false);
		showResult(result);
	}

	/** Saves the fight on show in the place of another one. */
	async function overwrite(saved: SavedFight) {
		if (!fight) return;
		setNotice(null);
		setSaving(true);
		const result = await replace(saved.id, getNewName(saved), fight);
		setSaving(false);
		showResult(result);
	}

	function open(saved: SavedFight) {
		if (onOpen(saved)) onOpened?.();
		else setNotice("broken");
	}

	function deleteFight({ id }: SavedFight) {
		setNotice(null);
		remove(id);
	}

	/** Does what a button of a saved fight is for, once the player has pressed it twice. */
	function confirm(action: Confirmed, saved: SavedFight) {
		if (confirming?.id !== saved.id) {
			setConfirming({ id: saved.id, action });
			return;
		}
		setConfirming(null);
		if (action === "overwrite") {
			setFocusing(saved.id);
			void overwrite(saved);
		} else {
			const index = fights?.indexOf(saved) ?? 0;
			setFocusing((fights?.[index + 1] ?? fights?.[index - 1])?.id);
			deleteFight(saved);
		}
	}

	const canSave = Boolean(fight && place && !isSaving && !shown);
	const current = shown ?? changed;

	return (
		<div className={cn("flex min-h-0 flex-1 flex-col", className)}>
			{(name || notice) && (
				<div className="space-y-3 border-b p-3">
					{name && (
						<div className="flex gap-2">
							{changed && (
								<Button
									variant="outline"
									title={`Save the changes to ${changed.name}`}
									disabled={!canSave}
									onClick={() => overwrite(changed)}
									className="flex-1"
								>
									<Save />
									Save changes
								</Button>
							)}
							<Button
								variant="outline"
								disabled={!canSave}
								onClick={saveShown}
								className="flex-1"
							>
								{shown ? (
									<BookmarkCheck />
								) : isSaving ? (
									<LoaderCircle className="animate-spin" />
								) : (
									<BookmarkPlus />
								)}
								{shown
									? "Saved"
									: changed
										? "Save as new"
										: `Save this ${kind}`}
							</Button>
						</div>
					)}
					{notice === "full" && place === "browser" && providers.length > 0 ? (
						<div className="space-y-3">
							<div role="alert" className="space-y-1 text-sm">
								<p className="font-medium">Save more with a free account</p>
								<p className="text-pretty text-muted-foreground">
									To go easy on your browser, we keep only {MAX_BROWSER_FIGHTS}{" "}
									{kind}s in it. Once you sign in, we'll save this one and move
									the rest from your browser to our database, where there's room
									for {MAX_SAVED_FIGHTS}.
								</p>
							</div>
							<SignInButtons
								providers={providers}
								onStart={() => name && fight && saveAfterSignIn(name, fight)}
							/>
						</div>
					) : (
						notice && (
							<p role="alert" className="text-sm text-muted-foreground">
								{getNotice(notice, place, kind)}
							</p>
						)
					)}
				</div>
			)}
			{place && (
				<div className="flex items-baseline justify-between px-3 pt-3 pb-1 text-xs text-muted-foreground">
					<span>
						{place === "account" ? "In your account" : "In this browser"}
					</span>
					{fights && (
						<span className="tabular-nums">
							{fights.length} of {max}
						</span>
					)}
				</div>
			)}
			{fights === undefined ? (
				<p className="p-3 text-sm text-muted-foreground">
					{isFailed ? (
						`Your saved ${kind}s couldn't be loaded.`
					) : (
						<LoaderCircle className="size-4 animate-spin" />
					)}
				</p>
			) : fights.length === 0 ? (
				<p className="px-3 pb-3 text-sm text-muted-foreground">
					Saved {kind}s show up here.
				</p>
			) : (
				// At least one fight shows, however little room the rest leaves.
				<ul className="min-h-14 space-y-1 overflow-y-auto p-1">
					{fights.map((saved) => {
						const isCurrent = saved.id === current?.id;
						const isRenamed = saved.id === renaming?.id;
						const asked =
							confirming?.id === saved.id ? confirming.action : null;
						return (
							<li
								key={saved.id}
								className={cn(
									"relative flex items-center rounded-md pr-1 transition-colors",
									isCurrent
										? "bg-selected text-selected-foreground"
										: canOpen && !isRenamed && "hover:bg-accent",
								)}
							>
								{renaming && isRenamed ? (
									<form
										data-renaming
										onSubmit={(event) => {
											event.preventDefault();
											stopRenaming({ isKept: true, isKeyboard: true });
										}}
										className="flex min-w-0 flex-1 items-center gap-1 py-2 pl-1"
									>
										<NameField
											value={renaming.name}
											onChange={(name) => setRenaming({ id: saved.id, name })}
											onBlur={() =>
												stopRenaming({ isKept: true, isKeyboard: false })
											}
											onCancel={() =>
												stopRenaming({ isKept: false, isKeyboard: true })
											}
										/>
										<Button
											type="submit"
											variant="ghost"
											size="icon-sm"
											aria-label="Keep this name"
											// The name keeps the focus, since losing it would end renaming before the click.
											onMouseDown={(event) => event.preventDefault()}
										>
											<Check />
										</Button>
									</form>
								) : (
									<>
										{/* The button reaches over the whole line, below the buttons next to it. */}
										<button
											type="button"
											disabled={!canOpen}
											aria-current={isCurrent || undefined}
											title={saved.name}
											onClick={() => open(saved)}
											className="min-w-0 flex-1 cursor-pointer px-2 py-1.5 text-left outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-[3px] focus-visible:after:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
										>
											<span className="line-clamp-2 text-sm wrap-break-word">
												{saved.name}
											</span>
											<span className="block text-xs text-muted-foreground">
												{formatDate(saved.createdAt)}
												{saved.id === changed?.id && " · Changed"}
											</span>
										</button>
										{canSave && !isReadOnly && asked !== "delete" && (
											<ConfirmedButton
												label="Overwrite"
												name={saved.name}
												isAsking={asked === "overwrite"}
												onClick={() => confirm("overwrite", saved)}
												onBlur={() => setConfirming(null)}
											>
												<Save />
											</ConfirmedButton>
										)}
										{!asked && !isReadOnly && (
											<Button
												ref={(button) => {
													if (button)
														renameButtons.current.set(saved.id, button);
													else renameButtons.current.delete(saved.id);
												}}
												variant="ghost"
												size="icon-sm"
												title="Rename"
												aria-label={`Rename ${saved.name}`}
												onClick={() => startRenaming(saved)}
												className={ROW_BUTTON}
											>
												<Pencil />
											</Button>
										)}
										{asked !== "overwrite" && !isReadOnly && (
											<ConfirmedButton
												label="Delete"
												name={saved.name}
												isAsking={asked === "delete"}
												onClick={() => confirm("delete", saved)}
												onBlur={() => setConfirming(null)}
											>
												<Trash2 />
											</ConfirmedButton>
										)}
									</>
								)}
							</li>
						);
					})}
				</ul>
			)}
		</div>
	);
}

/** The buttons of a saved fight stand out from its line, which is highlighted at the same time. */
const ROW_BUTTON =
	"relative z-10 text-muted-foreground hover:bg-foreground/10 focus-visible:bg-foreground/10";

interface ConfirmedButtonProps {
	/** What the button does. */
	label: string;
	/** The name of the saved fight. */
	name: string;
	/** Whether the player has pressed it once, so that it says what pressing it again does. */
	isAsking: boolean;
	onClick: () => void;
	onBlur: () => void;
	/** The icon. */
	children: ReactNode;
}

/** A button of a saved fight that does nothing until the player has pressed it twice. */
function ConfirmedButton({
	label,
	name,
	isAsking,
	onClick,
	onBlur,
	children,
}: ConfirmedButtonProps) {
	return (
		<Button
			variant="ghost"
			size={isAsking ? "sm" : "icon-sm"}
			title={isAsking ? undefined : label}
			aria-label={isAsking ? undefined : `${label} ${name}`}
			onClick={onClick}
			onBlur={onBlur}
			className={cn(
				ROW_BUTTON,
				isAsking && "bg-foreground/10 text-foreground hover:bg-foreground/20",
			)}
		>
			{children}
			{isAsking && label}
		</Button>
	);
}

interface NameFieldProps {
	value: string;
	onChange: (name: string) => void;
	onBlur: () => void;
	/** Called when the player presses Escape, to keep the old name. */
	onCancel: () => void;
}

/** The name of a saved fight while the player types a new one, over the old one. */
function NameField({ value, onChange, onBlur, onCancel }: NameFieldProps) {
	const input = useRef<HTMLInputElement>(null);

	useEffect(() => {
		input.current?.focus();
	}, []);

	return (
		<input
			ref={input}
			aria-label="Name"
			autoComplete="off"
			enterKeyHint="done"
			maxLength={MAX_NAME_LENGTH}
			value={value}
			onChange={(event) => onChange(event.target.value)}
			onFocus={(event) => event.target.select()}
			onBlur={onBlur}
			onKeyDown={(event) => {
				if (event.key === "Escape") onCancel();
			}}
			// Phones zoom in on text smaller than this when it gets the focus.
			className="h-8 min-w-0 flex-1 rounded-md bg-accent px-2 text-base outline-none focus:ring-2 focus:ring-ring md:text-sm"
		/>
	);
}

function getNotice(
	notice: Notice,
	place: "browser" | "account" | null,
	kind: SavedKind,
) {
	switch (notice) {
		case "full":
			return place === "account"
				? `You've saved ${MAX_SAVED_FIGHTS} ${kind}s, as many as an account keeps. Overwrite or delete one.`
				: `Your browser keeps up to ${MAX_BROWSER_FIGHTS} ${kind}s. Overwrite or delete one.`;
		case "failed":
			return "Saving didn't work. Try again.";
		case "offline":
			return "You're offline. Save again once you're online.";
		case "broken":
			return `That ${kind} can't be opened anymore.`;
	}
}

/** The time for fights saved today, and otherwise the day, with the year if it isn't this one. */
export function formatDate(date: Date): string {
	const now = new Date();
	if (date.toDateString() === now.toDateString()) {
		return date.toLocaleTimeString(undefined, {
			hour: "numeric",
			minute: "2-digit",
		});
	}
	return date.toLocaleDateString(undefined, {
		day: "numeric",
		month: "short",
		year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
	});
}
