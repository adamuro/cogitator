import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface FoldProps {
	id: string;
	isFolded: boolean;
	/** Whether it moves when it folds, which it only does once the player has folded something. */
	isAnimated: boolean;
	children: ReactNode;
}

/**
 * What folds away under the header of a panel on smaller screens, where the panels are lines above the result.
 * Larger screens fold the whole panel to the side instead.
 */
export function Fold({ id, isFolded, isAnimated, children }: FoldProps) {
	return (
		<div
			id={id}
			inert={isFolded}
			className={cn(
				"grid lg:grid-rows-[1fr]",
				isFolded ? "grid-rows-[0fr]" : "grid-rows-[1fr]",
				isAnimated &&
					"transition-[grid-template-rows] duration-300 ease-in-out motion-reduce:transition-none",
			)}
		>
			{/*
			 * Clipped only from below, so that rings around buttons still show at the sides. As narrow as the panel, so
			 * that long names, such as those of several detachments, are cut short rather than widening it.
			 */}
			<div className="min-h-0 min-w-0 overflow-y-clip">{children}</div>
		</div>
	);
}
