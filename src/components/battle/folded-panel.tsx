import type { BattleUnit, Side } from "@/battle/types";
import { getUnitName } from "@/battle/unit";
import { cn } from "@/lib/utils";
import { ChevronDown, PanelLeftOpen, PanelRightOpen } from "lucide-react";
import { SideIcon } from "./unit-header";

interface FoldedPanelProps {
	side: Side;
	unit: BattleUnit;
	/** Whether the whole column is folded, so that it's narrow on smaller screens too. */
	isNarrow: boolean;
	onUnfold: () => void;
}

/** What's left of the panel of a unit that the player has folded away. */
export function FoldedPanel({
	side,
	unit,
	isNarrow,
	onUnfold,
}: FoldedPanelProps) {
	const isAttacker = side === "attacker";

	return (
		<button
			type="button"
			onClick={onUnfold}
			aria-label={`Show the ${side}`}
			title={`Show the ${side}`}
			className={cn(
				"flex size-full items-center gap-3 px-5 py-4 text-left text-muted-foreground outline-none transition-colors hover:bg-card hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
				"wide:flex-col wide:px-0 wide:py-5",
				isNarrow && "lg:flex-col lg:px-0 lg:py-5",
			)}
		>
			{/* Larger screens open the panel from the side, and smaller ones down from the line. */}
			{isAttacker ? (
				<PanelLeftOpen className="hidden size-4 shrink-0 lg:block" />
			) : (
				<>
					<PanelLeftOpen className="hidden wide:hidden size-4 shrink-0 lg:block" />
					<PanelRightOpen className="wide:block hidden size-4 shrink-0" />
				</>
			)}
			<SideIcon side={side} className="shrink-0" />
			<span
				className={cn(
					"min-h-0 truncate font-medium text-foreground",
					"wide:[writing-mode:vertical-rl]",
					isNarrow && "lg:[writing-mode:vertical-rl]",
				)}
			>
				{getUnitName(unit)}
			</span>
			<ChevronDown className="ml-auto size-4 shrink-0 lg:hidden" />
		</button>
	);
}
