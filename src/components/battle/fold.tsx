import type { ReactNode } from "react";
import { Collapse } from "@/components/ui/collapse";
import { cn } from "@/lib/utils";

interface FoldProps {
	id: string;
	isFolded: boolean;
	/** Whether a window that was opened from it is on show, which it can be while it's folded. */
	isUsed?: boolean;
	/** Whether it moves when it folds, which it only does once the player has folded something. */
	isAnimated: boolean;
	children: ReactNode;
}

/**
 * What folds away under the header of a panel on smaller screens, where the panels are lines above the result.
 * Larger screens fold the whole panel to the side instead.
 */
export function Fold({
	id,
	isFolded,
	isUsed,
	isAnimated,
	children,
}: FoldProps) {
	return (
		<Collapse
			id={id}
			isOpen={!isFolded}
			isUsed={isUsed}
			className={cn("lg:grid-rows-[1fr]", !isAnimated && "transition-none")}
		>
			{children}
		</Collapse>
	);
}
