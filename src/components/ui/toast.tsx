"use client";

import { Check, type LucideIcon, X } from "lucide-react";
import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react";
import { cn } from "@/lib/utils";
import { Button } from "./button";
import { NameField } from "./name-field";

/** Something that the player did, which a toast says, with a way to take it back or to name what it made. */
export interface Toast {
	/** The icon of the button that did it. */
	icon: LucideIcon;
	/** What happened, such as "Saved". */
	message: string;
	/** What it happened to, such as the name of a fight. */
	name?: string;
	/** Takes back what happened. */
	onUndo?: () => void;
	/** Lets the player type another name for what it happened to, in the toast. */
	rename?: {
		/** The longest name that the player can type. */
		maxLength: number;
		onRename: (name: string) => void;
	};
}

/** How long a toast stays, in milliseconds, while neither the pointer nor the focus is on it. */
const DURATION = 6000;

const ToastContext = createContext<(toast: Toast) => void>(() => {});

/** Shows toasts at the bottom of the screen, one at a time: a new one takes the place of the last one. */
export function ToastProvider({ children }: { children: ReactNode }) {
	const [shown, setShown] = useState<{ toast: Toast; id: number } | null>(null);
	const count = useRef(0);
	const show = useCallback((toast: Toast) => {
		count.current += 1;
		setShown({ toast, id: count.current });
	}, []);
	const close = useCallback(
		(id: number) =>
			setShown((current) => (current?.id === id ? null : current)),
		[],
	);

	return (
		<ToastContext.Provider value={show}>
			{children}
			{/* aria-live also keeps it from being hidden from screen readers while a sheet covers the page, so its Undo stays in reach. */}
			<div
				data-toast
				role="status"
				aria-live="polite"
				// Above the bar with the result, while phones show it.
				className="pointer-events-none fixed inset-x-0 bottom-0 z-60 flex justify-center p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] max-lg:in-data-result-bar:pb-[calc(max(0.75rem,env(safe-area-inset-bottom))+5.25rem)] sm:p-6"
			>
				{shown && (
					<ToastCard
						key={shown.id}
						id={shown.id}
						toast={shown.toast}
						onClose={close}
					/>
				)}
			</div>
		</ToastContext.Provider>
	);
}

/** Shows a toast, in the place of the one on show. */
export function useToast(): (toast: Toast) => void {
	return useContext(ToastContext);
}

/**
 * Keeps a menu or a dialog open while the player uses a toast, such as to undo what they did in it. For their
 * onInteractOutside.
 */
export function keepOpenForToasts(event: {
	target: EventTarget | null;
	preventDefault: () => void;
}) {
	if (event.target instanceof Element && event.target.closest("[data-toast]")) {
		event.preventDefault();
	}
}

interface ToastCardProps {
	id: number;
	toast: Toast;
	onClose: (id: number) => void;
}

function ToastCard({ id, toast, onClose }: ToastCardProps) {
	const { icon: Icon, message, name, onUndo, rename } = toast;
	const [isHovered, setHovered] = useState(false);
	const [isFocused, setFocused] = useState(false);
	/** The name that the player is typing, while they rename what it happened to. */
	const [renaming, setRenaming] = useState<string>();
	/** Whether renaming hasn't ended yet, so that the name losing the focus as it ends doesn't end it again. */
	const isRenaming = useRef(false);
	const [isClosing, setClosing] = useState(false);
	const isPaused = isHovered || isFocused || renaming !== undefined;

	const close = useCallback(() => {
		const isStill = window.matchMedia("(prefers-reduced-motion: reduce)");
		if (isStill.matches) onClose(id);
		else setClosing(true);
	}, [id, onClose]);

	const undo = useCallback(() => {
		onUndo?.();
		close();
	}, [onUndo, close]);

	// Ctrl+Z or ⌘Z undoes it too, except where the player types.
	useEffect(() => {
		if (!onUndo || isClosing) return;
		const undoOnKey = (event: KeyboardEvent) => {
			const isUndo =
				(event.ctrlKey || event.metaKey) &&
				!event.altKey &&
				!event.shiftKey &&
				event.key.toLowerCase() === "z";
			if (!isUndo || isEditable(event.target)) return;
			event.preventDefault();
			undo();
		};
		window.addEventListener("keydown", undoOnKey);
		return () => window.removeEventListener("keydown", undoOnKey);
	}, [onUndo, isClosing, undo]);

	function startRenaming() {
		isRenaming.current = true;
		setRenaming(name ?? "");
	}

	/** Keeps the name that the player typed, unless they cancel. */
	function stopRenaming(isKept: boolean) {
		if (!isRenaming.current) return;
		isRenaming.current = false;
		if (isKept && renaming !== undefined && renaming.trim() !== name) {
			rename?.onRename(renaming);
		}
		setRenaming(undefined);
		close();
	}

	/** Hides it, without the name that the player may be typing. */
	const closeButton = (
		<Button
			type="button"
			variant="ghost"
			size="icon-sm"
			aria-label="Close"
			// The name keeps the focus, since losing it would keep what the player typed.
			onMouseDown={(event) => event.preventDefault()}
			onClick={() => (renaming === undefined ? close() : stopRenaming(false))}
			className="text-muted-foreground"
		>
			<X />
		</Button>
	);

	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: it only waits while the player points at it or uses its buttons, and Escape closes it
		<div
			onPointerEnter={() => setHovered(true)}
			onPointerLeave={() => setHovered(false)}
			onFocus={() => setFocused(true)}
			onBlur={(event) => {
				if (!event.currentTarget.contains(event.relatedTarget)) {
					setFocused(false);
				}
			}}
			onKeyDown={(event) => {
				if (event.key === "Escape" && renaming === undefined) close();
			}}
			onAnimationEnd={(event) => {
				// Its own animation, not the line of its time.
				if (isClosing && event.target === event.currentTarget) onClose(id);
			}}
			className={cn(
				"pointer-events-auto relative flex min-h-14 w-full max-w-md items-center gap-3 overflow-hidden rounded-xl border border-foreground/10 bg-muted py-2 pr-2 pl-3 text-sm text-foreground shadow-(color:--shadow) shadow-xl ring-1 ring-(color:--edge)",
				isClosing
					? // It stays faded out until it's gone, instead of showing again for a moment.
						"pointer-events-none animate-out duration-150 ease-in fade-out-0 fill-mode-forwards zoom-out-95 slide-out-to-bottom-2"
					: "animate-in duration-200 ease-out fade-in-0 zoom-in-95 slide-in-from-bottom-4 motion-reduce:animate-none",
			)}
		>
			<span className="grid size-8 shrink-0 place-items-center rounded-lg bg-selected text-selected-foreground">
				<Icon className="size-4" />
			</span>
			{renaming !== undefined ? (
				<form
					data-renaming
					onSubmit={(event) => {
						event.preventDefault();
						stopRenaming(true);
					}}
					// The name that the player types starts where the old one was.
					className="-ml-2 flex min-w-0 flex-1 items-center gap-1"
				>
					<NameField
						value={renaming}
						maxLength={rename?.maxLength ?? renaming.length}
						onChange={setRenaming}
						onBlur={() => stopRenaming(true)}
						onCancel={() => stopRenaming(false)}
					/>
					<Button
						type="submit"
						variant="ghost"
						size="icon-sm"
						aria-label="Keep this name"
						// The name keeps the focus, since losing it would keep the name before the click.
						onMouseDown={(event) => event.preventDefault()}
						className="text-primary hover:text-primary"
					>
						<Check />
					</Button>
					{closeButton}
				</form>
			) : (
				<>
					<div className="flex min-w-0 flex-1 flex-col leading-snug">
						<span className="font-medium">{message}</span>{" "}
						{name && (
							<span className="truncate text-muted-foreground">{name}</span>
						)}
					</div>
					<div className="flex shrink-0 items-center">
						{rename && (
							<Button
								variant="ghost"
								size="sm"
								onClick={startRenaming}
								className="text-muted-foreground"
							>
								Rename
							</Button>
						)}
						{onUndo && (
							<Button
								variant="ghost"
								size="sm"
								onClick={undo}
								className="text-primary hover:bg-selected hover:text-selected-foreground"
							>
								Undo
							</Button>
						)}
						{closeButton}
					</div>
				</>
			)}
			{/* The time that it has left, which stands still while the player points at it or uses it. */}
			<span
				aria-hidden
				onAnimationEnd={close}
				style={{ animationDuration: `${DURATION}ms` }}
				className={cn(
					"absolute inset-x-0 bottom-0 h-0.5 origin-left animate-countdown bg-primary/50",
					isPaused && "paused",
				)}
			/>
		</div>
	);
}

/** Whether keys pressed there type, so that Ctrl+Z undoes the typing instead. */
function isEditable(target: EventTarget | null): boolean {
	return (
		target instanceof HTMLElement &&
		(target.isContentEditable ||
			["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
	);
}
