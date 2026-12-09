import { PanelLeftOpen, PanelRightOpen } from "lucide-react";
import type { BattleUnit, Side } from "@/battle/types";
import { getUnitName } from "@/battle/unit";
import { cn } from "@/lib/utils";
import { SideIcon } from "./unit-header";

interface FoldedPanelProps {
	side: Side;
	unit: BattleUnit;
	/** Whether the whole column is folded, so that it's narrow on smaller screens too. */
	isNarrow: boolean;
	onUnfold: () => void;
}

/**
 * What's left of the panel of a unit that the player has folded away, on larger screens. Smaller ones keep the line at
 * the top of the panel instead.
 */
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
				"hidden size-full items-center gap-3 px-5 py-4 text-left text-muted-foreground transition-colors outline-none hover:bg-card hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset lg:flex",
				"wide:flex-col wide:px-0 wide:py-5",
				isNarrow && "lg:flex-col lg:px-0 lg:py-5",
			)}
		>
			{isAttacker ? (
				<PanelLeftOpen className="size-4 shrink-0" />
			) : (
				<>
					<PanelLeftOpen className="size-4 shrink-0 wide:hidden" />
					<PanelRightOpen className="hidden size-4 shrink-0 wide:block" />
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
		</button>
	);
}
