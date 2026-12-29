"use client";

import { ArrowDown } from "lucide-react";
import { type RefObject, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { formatFixed } from "@/lib/number";
import { cn } from "@/lib/utils";
import type { Figure } from "./figures";

/** The bar covers the bottom of the screen, so the result has to come above it to be in view, in pixels. */
const BAR_ROOM = 96;
/** More than any page is tall, in pixels. */
const ALL_ABOVE = 1_000_000;
/** The room above the card once the page has scrolled to it, in pixels. */
const CARD_MARGIN = 12;

interface ResultBarProps {
	/** The figures of the result, which the bar stands in for while they're further down the page. */
	target: RefObject<HTMLElement | null>;
	main: Figure;
	/** The chance to destroy the target. */
	destroyed: string;
	/** Set while a newer result is simulated. */
	isOutdated: boolean;
}

/**
 * The result at the bottom of the screen of phones and tablets while it's further down the page, such as while the
 * player changes the units above it. Pressing it scrolls to the result.
 */
export function ResultBar({
	target,
	main,
	destroyed,
	isOutdated,
}: ResultBarProps) {
	const [isMounted, setIsMounted] = useState(false);
	const [isAway, setIsAway] = useState(false);

	useEffect(() => {
		setIsMounted(true);
		const element = target.current;
		if (!element) return;
		// The bar isn't for players who have scrolled past the result, to the charts below it, so everything above the
		// screen counts as in view. A jump past the result, such as to the end of the page, would go unnoticed otherwise,
		// because the result is out of view before it and after it.
		const observer = new IntersectionObserver(
			(entries) => {
				const latest = entries.at(-1);
				if (latest) setIsAway(!latest.isIntersecting);
			},
			{ rootMargin: `${ALL_ABOVE}px 0px -${BAR_ROOM}px 0px` },
		);
		observer.observe(element);
		return () => observer.disconnect();
	}, [target]);

	// Toasts go above the bar while it's shown.
	useEffect(() => {
		if (!isAway) return;
		const root = document.documentElement;
		root.dataset.resultBar = "";
		return () => {
			delete root.dataset.resultBar;
		};
	}, [isAway]);

	const scrollToResult = () => {
		const card = target.current?.closest("section") ?? target.current;
		if (!card) return;
		const top = card.getBoundingClientRect().top + window.scrollY - CARD_MARGIN;
		const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches
			? "instant"
			: "smooth";
		window.scrollTo({ top, behavior });
	};

	if (!isMounted) return null;
	return createPortal(
		<button
			type="button"
			inert={!isAway}
			onClick={scrollToResult}
			className={cn(
				"fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center gap-6 rounded-xl border bg-popover py-2.5 pr-3 pl-4 text-left shadow-(color:--shadow) shadow-lg transition duration-200 outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none lg:hidden",
				!isAway && "pointer-events-none translate-y-3 opacity-0",
			)}
		>
			<span className="sr-only">Go to the result: </span>
			{/* Like the cards of the result, the numbers fade if a newer one takes long. */}
			<span
				className={cn(
					"flex items-end gap-6 transition-opacity duration-300",
					isOutdated && "opacity-50 delay-300",
				)}
			>
				<Item figure={main} isMain />
				<Item figure={{ label: "destroyed", value: destroyed }} />
			</span>
			<ArrowDown className="ml-auto size-5 shrink-0 text-muted-foreground" />
		</button>,
		document.body,
	);
}

interface ItemProps {
	figure: Figure;
	isMain?: boolean;
}

/** A number with what it means below it, like the figures of the card. */
function Item({ figure: { label, value, total }, isMain }: ItemProps) {
	return (
		<span className="flex flex-col gap-1">
			<span className="leading-none whitespace-nowrap">
				<span
					className={cn(
						"font-bold",
						isMain ? "text-2xl font-stretch-115%" : "text-lg",
					)}
				>
					{value}
				</span>
				{total !== undefined && (
					<span className="text-sm text-muted-foreground">
						{" "}
						/ {formatFixed(total)}
					</span>
				)}
			</span>
			<span className="text-xs leading-tight text-muted-foreground">
				{label}
			</span>
		</span>
	);
}
