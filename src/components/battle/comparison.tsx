"use client";

import { type ReactNode, useState } from "react";
import { DialogContent, focusDialog } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** What a button that opens a window that compares units looks like. */
export const COMPARISON_BUTTON =
	"flex w-full items-center gap-2.5 rounded-lg bg-muted px-4 py-2.5 text-left leading-tight font-medium transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-accent";

/**
 * Follows a value while a dialog is open. While it closes, the value stays what it was, so that the units aren't compared
 * again for the fight that the player chose from it.
 */
export function useWhileOpen<T>(value: T, isOpen: boolean): T {
	const [last, setLast] = useState(value);
	if (isOpen && value !== last) setLast(value);
	return isOpen ? value : last;
}

interface ComparisonContentProps {
	children: ReactNode;
	/** Puts the focus back where it belongs, if no button of its own opened it. */
	onCloseAutoFocus?: (event: Event) => void;
	className?: string;
}

/** The dialog that units are compared in. */
export function ComparisonContent({
	children,
	onCloseAutoFocus,
	className,
}: ComparisonContentProps) {
	return (
		<DialogContent
			showCloseButton={false}
			onOpenAutoFocus={focusDialog}
			onCloseAutoFocus={onCloseAutoFocus}
			className={cn(
				"flex h-[min(60rem,90dvh)] flex-col gap-0 overflow-hidden bg-card p-0 outline-none",
				className,
			)}
		>
			{children}
		</DialogContent>
	);
}

interface LoadingProps {
	/** What's being done. */
	text: string;
	done: number;
	total: number;
}

/** How far the units are compared, in the place of the units. */
export function Loading({ text, done, total }: LoadingProps) {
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

/** Says why there are no units, with what the player can do about it, if anything. */
export function Message({ children }: { children: ReactNode }) {
	return (
		<div className="flex flex-1 flex-col items-center justify-center gap-4 p-6 text-center text-muted-foreground">
			{children}
		</div>
	);
}
