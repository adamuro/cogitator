"use client";

import {
	Bookmark,
	BookmarkCheck,
	BookmarkPlus,
	Check,
	LoaderCircle,
	Pencil,
	Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { SavedFight } from "@/battle/saved";
import type { SharedFight } from "@/battle/share";
import { SignInButtons } from "@/components/sign-in-buttons";
import { Button } from "@/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { saveAfterSignIn, useSavedFights } from "@/hooks/saved-fights";
import {
	MAX_BROWSER_FIGHTS,
	MAX_NAME_LENGTH,
	MAX_SAVED_FIGHTS,
} from "@/lib/saved-fights";
import type { Provider } from "@/lib/sign-in";
import { cn } from "@/lib/utils";

/** Why the fight wasn't saved or opened. */
type Notice = "full" | "failed" | "broken";

interface SavedFightsProps {
	/** Who fights whom, or null if there's no fight to save. */
	name: string | null;
	/** The fight on show, the way that it's saved. Null until it can be described, once the catalogue has loaded. */
	fight: SharedFight | null;
	/** The saved fight that's on show, if it's one of them. */
	shown: SavedFight | undefined;
	/** Whether saved fights can be opened, which needs the catalogue. */
	canOpen: boolean;
	providers: Provider[];
	/** Shows a saved fight. Returns false if it can't be opened anymore. */
	onOpen: (fight: SavedFight) => boolean;
	/** Called once a saved fight is on show, to close what the list is in. */
	onOpened?: () => void;
	className?: string;
}

/** The saved fights in a menu next to the logo, on screens that have room for it. */
export function SavedFightsMenu(props: SavedFightsProps) {
	const [isOpen, setOpen] = useState(false);

	return (
		<Popover open={isOpen} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<Button variant="ghost" size="sm">
					<Bookmark className={cn(props.shown && "fill-current")} />
					Saved fights
				</Button>
			</PopoverTrigger>
			{/* The list scrolls below the button that saves, and all of it scrolls on screens too short for both. */}
			<PopoverContent
				align="start"
				onEscapeKeyDown={keepOpenWhileRenaming}
				className="flex max-h-[min(36rem,var(--radix-popover-content-available-height))] w-80 flex-col overflow-y-auto p-0"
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

/** Saves the fight on show, and lists the saved ones to open, rename or delete. */
export function SavedFights({
	name,
	fight,
	shown,
	canOpen,
	providers,
	onOpen,
	onOpened,
	className,
}: SavedFightsProps) {
	const { place, max, fights, isFailed, save, rename, remove } =
		useSavedFights();
	const [notice, setNotice] = useState<Notice | null>(null);
	const [isSaving, setSaving] = useState(false);
	/** The fight whose delete button asks to be pressed again. */
	const [deleting, setDeleting] = useState<string | null>(null);
	/** The fight that the player is renaming, with the name that they're typing. */
	const [renaming, setRenaming] = useState<{ id: string; name: string }>();
	/** Whether renaming hasn't ended yet, so that the name losing the focus as it ends doesn't end it again. */
	const isRenaming = useRef(false);
	/** The rename buttons of the fights, which get the focus back when renaming ends from the keyboard. */
	const renameButtons = useRef(new Map<string, HTMLButtonElement>());
	const [focusing, setFocusing] = useState<string>();

	useEffect(() => {
		if (!focusing) return;
		renameButtons.current.get(focusing)?.focus();
		setFocusing(undefined);
	}, [focusing]);

	function startRenaming({ id, name }: SavedFight) {
		isRenaming.current = true;
		setDeleting(null);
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
		if (result !== "saved") setNotice(result);
	}

	function open(saved: SavedFight) {
		if (onOpen(saved)) onOpened?.();
		else setNotice("broken");
	}

	function deleteFight(id: string) {
		if (deleting !== id) {
			setDeleting(id);
			return;
		}
		setDeleting(null);
		setNotice(null);
		remove(id);
	}

	return (
		<div className={cn("flex min-h-0 flex-1 flex-col", className)}>
			{(name || notice) && (
				<div className="space-y-3 border-b p-3">
					{name && (
						<Button
							variant="outline"
							className="w-full"
							disabled={!fight || !place || isSaving || Boolean(shown)}
							onClick={saveShown}
						>
							{shown ? (
								<BookmarkCheck />
							) : isSaving ? (
								<LoaderCircle className="animate-spin" />
							) : (
								<BookmarkPlus />
							)}
							{shown ? "Saved" : "Save this fight"}
						</Button>
					)}
					{notice === "full" && place === "browser" && providers.length > 0 ? (
						<div className="space-y-3">
							<div role="alert" className="space-y-1 text-sm">
								<p className="font-medium">Save more with a free account</p>
								<p className="text-pretty text-muted-foreground">
									To go easy on your browser, we keep only {MAX_BROWSER_FIGHTS}{" "}
									fights in it. Once you sign in, we'll save this one and move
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
								{getNotice(notice, place)}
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
						"Your fights couldn't be loaded."
					) : (
						<LoaderCircle className="size-4 animate-spin" />
					)}
				</p>
			) : fights.length === 0 ? (
				<p className="px-3 pb-3 text-sm text-muted-foreground">
					Fights you save show up here.
				</p>
			) : (
				// At least one fight shows, however little room the rest leaves.
				<ul className="min-h-12 overflow-y-auto px-1 pb-1">
					{fights.map((saved) => {
						const isShown = saved.id === shown?.id;
						return (
							<li
								key={saved.id}
								className={cn(
									"flex items-center gap-1 rounded-md pr-1",
									isShown && "bg-accent",
								)}
							>
								{renaming?.id === saved.id ? (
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
										<button
											type="button"
											disabled={!canOpen}
											aria-current={isShown || undefined}
											title={saved.name}
											onClick={() => open(saved)}
											className="min-w-0 flex-1 cursor-pointer rounded-md px-2 py-1.5 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
										>
											<span className="block truncate text-sm">
												{saved.name}
											</span>
											<span className="block text-xs text-muted-foreground">
												{formatDate(saved.createdAt)}
											</span>
										</button>
										<Button
											ref={(button) => {
												if (button) renameButtons.current.set(saved.id, button);
												else renameButtons.current.delete(saved.id);
											}}
											variant="ghost"
											size="icon-sm"
											aria-label={`Rename ${saved.name}`}
											onClick={() => startRenaming(saved)}
											className="text-muted-foreground"
										>
											<Pencil />
										</Button>
										<Button
											variant="ghost"
											size={deleting === saved.id ? "sm" : "icon-sm"}
											aria-label={
												deleting === saved.id
													? undefined
													: `Delete ${saved.name}`
											}
											onClick={() => deleteFight(saved.id)}
											onBlur={() => setDeleting(null)}
											className="text-muted-foreground"
										>
											<Trash2 />
											{deleting === saved.id && "Delete"}
										</Button>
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

function getNotice(notice: Notice, place: "browser" | "account" | null) {
	switch (notice) {
		case "full":
			return place === "account"
				? `You've saved ${MAX_SAVED_FIGHTS} fights, as many as an account keeps. Delete one to save this one.`
				: `Your browser keeps up to ${MAX_BROWSER_FIGHTS} fights. Delete one to save this one.`;
		case "failed":
			return "Saving didn't work. Try again.";
		case "broken":
			return "That fight can't be opened anymore.";
	}
}

/** The time for fights saved today, and otherwise the day, with the year if it isn't this one. */
function formatDate(date: Date): string {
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
