import type { ReactNode } from "react";
import type { Side } from "@/battle/types";
import { cn } from "@/lib/utils";
import { Fold } from "./fold";
import { FoldedPanel } from "./folded-panel";
import { UnitHeader } from "./unit-header";

const COLUMN = "wide:sticky wide:top-14 wide:h-[calc(100dvh-3.5rem)]";
/** Keeps room for the scrollbar, so that nothing moves sideways when a section opens. */
const PANEL = `${COLUMN} p-5 wide:overflow-y-auto wide:[scrollbar-gutter:stable]`;
/** Smaller screens keep the line at the top of a folded panel, in the same place. */
const FOLDED_PANEL = `${COLUMN} max-lg:p-5`;

interface PanelProps {
	side: Side;
	/** What it's for, such as "Attacker". */
	title: string;
	/** The name of the unit, or of all of them, which stays on show while the panel is folded. */
	name: string;
	/** What they cost, or null if that isn't known. */
	points: number | null;
	isFolded: boolean;
	/** Whether a window that was opened from it is on show, which it can be while it's folded. */
	isUsed?: boolean;
	/** Whether the other panel is folded too, so that their column is narrow on smaller screens. */
	isNarrow: boolean;
	/** Whether it moves when it folds, which it only does once the player has folded something. */
	isAnimated: boolean;
	onFold: (isFolded: boolean) => void;
	className?: string;
	children: ReactNode;
}

/** The settings of one side of the fight, which fold away to the side, or up into a line on smaller screens. */
export function Panel({
	side,
	title,
	name,
	points,
	isFolded,
	isUsed,
	isNarrow,
	isAnimated,
	onFold,
	className,
	children,
}: PanelProps) {
	const details = `${side}-details`;
	const shared = { side, title, name };

	return (
		<section
			data-scrolls
			className={cn(
				isFolded ? FOLDED_PANEL : PANEL,
				isNarrow && "lg:flex-1",
				className,
			)}
		>
			{isFolded && (
				<FoldedPanel
					{...shared}
					isNarrow={isNarrow}
					onUnfold={() => onFold(false)}
				/>
			)}
			<div className={cn(isFolded && "lg:hidden")}>
				<UnitHeader
					{...shared}
					points={points}
					isFolded={isFolded}
					details={details}
					onFold={onFold}
				/>
				<Fold
					id={details}
					isFolded={isFolded}
					isUsed={isUsed}
					isAnimated={isAnimated}
				>
					{children}
				</Fold>
			</div>
		</section>
	);
}
