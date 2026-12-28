import { Activity, type ReactNode } from "react";
import { useHasBeen } from "@/hooks/has-been";
import { cn } from "@/lib/utils";

interface CollapseProps {
	id?: string;
	isOpen: boolean;
	/** Whether something in it is on show even while it's closed, such as a window that was opened from it. */
	isUsed?: boolean;
	className?: string;
	children: ReactNode;
}

/**
 * Opens and closes smoothly, however high its content is. What's closed can't be reached with the keyboard. Until it
 * first opens, React only prepares it once everything else is on show, so that the page doesn't have to wait for it.
 */
export function Collapse({
	id,
	isOpen,
	isUsed = false,
	className,
	children,
}: CollapseProps) {
	const isNeeded = useHasBeen(isOpen || isUsed);
	return (
		<div
			id={id}
			inert={!isOpen}
			className={cn(
				"grid transition-[grid-template-rows] duration-300 ease-in-out motion-reduce:transition-none",
				isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
				className,
			)}
		>
			{/*
			 * Clipped only from above and below, so that rings around buttons still show at the sides. As narrow as what
			 * it's in, so that long names, such as those of several detachments, are cut short rather than widening it.
			 */}
			<div className="min-h-0 min-w-0 overflow-y-clip">
				<Activity mode={isNeeded ? "visible" : "hidden"}>{children}</Activity>
			</div>
		</div>
	);
}
