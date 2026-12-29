"use client";

import { ChevronUp } from "lucide-react";
import { createContext, type ReactNode, useContext, useId } from "react";
import {
	isSectionOpen,
	type SectionId,
	type Sections,
} from "@/battle/sections";
import type { BattleUnit } from "@/battle/types";
import { Collapse } from "@/components/ui/collapse";
import { useCatalogue } from "@/hooks/catalogue";
import { cn } from "@/lib/utils";

interface SectionsContext {
	isOpen: (id: SectionId) => boolean;
	setOpen: (id: SectionId, isOpen: boolean) => void;
}

const SectionsContext = createContext<SectionsContext>({
	isOpen: () => true,
	setOpen: () => {},
});

/** Lets a part of a panel open or close its sections, such as one with something new in it. */
export const useSections = () => useContext(SectionsContext);

interface PanelSectionsProps {
	unit: BattleUnit;
	/** Those that the player opened or closed. */
	sections: Sections;
	onChange: (sections: Sections) => void;
	children: ReactNode;
}

/**
 * The sections of a unit's panel. Some of them need the units, and would push the others down once those are there. So
 * next to a result that shows before, all of them wait. Smaller screens have them in a panel that's folded then.
 */
export function PanelSections({
	unit,
	sections,
	onChange,
	children,
}: PanelSectionsProps) {
	const { isLoading } = useCatalogue();

	return (
		<SectionsContext
			value={{
				isOpen: (id) => isSectionOpen(sections, id, unit),
				setOpen: (id, isOpen) => onChange({ ...sections, [id]: isOpen }),
			}}
		>
			{/* Wider than the line above it, whose text is then as far from the edge of the panel as it was. */}
			<div
				className={cn(
					"-mx-2 space-y-2 pt-2 transition-opacity duration-300",
					isLoading && "lg:invisible lg:opacity-0",
				)}
			>
				{children}
			</div>
		</SectionsContext>
	);
}

interface PanelSectionProps {
	id: SectionId;
	title: string;
	/** What's in it, in a few words, shown while it's closed. */
	summary?: ReactNode;
	/** What the player switched on in it, shown while it's closed, since it changes the result. */
	active?: string[];
	/** The rules that belong in it but aren't counted, which are named whether it's open or closed. */
	uncounted?: string[];
	/** Left out if there's nothing to set. */
	children?: ReactNode;
}

/** A part of the settings of a unit, under a title that opens and closes it. */
export function PanelSection({
	id,
	title,
	summary,
	active = [],
	uncounted = [],
	children,
}: PanelSectionProps) {
	const sections = useSections();
	const isOpen = sections.isOpen(id);
	const content = useId();
	const hasSummary = Boolean(summary) || active.length > 0;
	const note = uncounted.length > 0 && (
		<p className="-mt-1 px-4 pb-3 text-sm leading-snug text-muted-foreground">
			Not counted: {uncounted.join(", ")}
		</p>
	);

	if (!children) {
		return (
			<section className="rounded-xl bg-card">
				<h3 className="px-4 py-3 leading-tight font-semibold">{title}</h3>
				{note}
			</section>
		);
	}
	return (
		<section className="relative rounded-xl bg-card">
			{/* All of a closed section can be pressed, and only the title of an open one. */}
			<h3 className={cn(isOpen && "relative")}>
				<button
					type="button"
					aria-expanded={isOpen}
					aria-controls={content}
					onClick={() => sections.setOpen(id, !isOpen)}
					className="group flex w-full items-center justify-between gap-2 px-4 py-3 text-left leading-tight font-semibold outline-none after:absolute after:inset-0 after:rounded-xl after:transition-colors hover:after:bg-foreground/3 focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset"
				>
					{title}
					<ChevronUp
						className={cn(
							"size-4 shrink-0 text-muted-foreground transition-[rotate,color] duration-300 group-hover:text-foreground motion-reduce:transition-none",
							!isOpen && "rotate-180",
						)}
					/>
				</button>
			</h3>
			{hasSummary && (
				<Collapse isOpen={!isOpen}>
					<div className="-mt-1 px-4 pb-3 text-sm leading-snug text-muted-foreground">
						{summary}
						{active.length > 0 && (
							<ul className="flex flex-wrap gap-1.5 pt-1">
								{active.map((name) => (
									<li
										key={name}
										className="rounded-md bg-selected px-2 py-1 leading-tight text-selected-foreground"
									>
										{name}
									</li>
								))}
							</ul>
						)}
					</div>
				</Collapse>
			)}
			<Collapse id={content} isOpen={isOpen}>
				<div className="px-4 pt-1 pb-4">{children}</div>
			</Collapse>
			{note}
		</section>
	);
}
