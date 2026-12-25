"use client";

import { Check, Plus } from "lucide-react";
import { useMemo } from "react";
import { describeTypes, getAttacks, nameAttackers } from "@/battle/attackers";
import { formatDestroyed, getDestroyed, type Measure } from "@/battle/matchups";
import { formatChance } from "@/battle/outcome";
import type { Battle } from "@/battle/types";
import { getUnitName } from "@/battle/unit";
import { Button } from "@/components/ui/button";
import { useSequence } from "@/hooks/analysis";
import { cn } from "@/lib/utils";

export interface PickButtonProps {
	/** Who attacks whom, such as "Infernus Squad against Boyz". */
	fight: string;
	/** How many of the unit its list has, and how many of them the player picked. */
	count: number;
	picked: number;
	/** Whether as many units are picked as can attack one target. */
	isFull: boolean;
	onPick: () => void;
}

/**
 * The button on a row of a card that has the unit attack its target together with others. Pressing it again adds
 * another one like it, if the list has one, and then removes them.
 */
export function PickButton({
	fight,
	count,
	picked,
	isFull,
	onPick,
}: PickButtonProps) {
	const isPicked = picked > 0;
	return (
		<button
			type="button"
			aria-pressed={isPicked}
			aria-label={`Attack together: ${picked > 1 ? `${picked}× ` : ""}${fight}`}
			title={
				picked === 0
					? "Attack together with others"
					: picked < count && !isFull
						? "Add another one"
						: "Remove"
			}
			disabled={isFull && !isPicked}
			onClick={onPick}
			// With a mouse, it's there while it's needed. Fingers can press it anywhere from there to the end of the row.
			className="group/pick absolute inset-y-0 right-12 flex pt-1.75 opacity-0 transition-opacity outline-none group-hover/row:opacity-100 group-has-focus-visible/row:opacity-100 group-data-picking/row:opacity-100 disabled:invisible sm:pt-1.25 pointer-coarse:right-0 pointer-coarse:w-22 pointer-coarse:pl-1 pointer-coarse:opacity-100"
		>
			<span className="flex w-9 justify-center">
				<span
					className={cn(
						"flex h-5 min-w-5 items-center justify-center rounded-full border text-xs font-semibold transition-colors group-focus-visible/pick:ring-2 group-focus-visible/pick:ring-ring",
						isPicked
							? "border-primary bg-primary text-primary-foreground"
							: "border-muted-foreground/40 text-muted-foreground group-hover/pick:border-foreground group-hover/pick:text-foreground",
						isPicked && count > 1 && "px-1",
					)}
				>
					{!isPicked ? (
						<Plus className="size-3" />
					) : count > 1 ? (
						`${picked}×`
					) : (
						<Check className="size-3" strokeWidth={3} />
					)}
				</span>
			</span>
		</button>
	);
}

/** What the number of a measure counts. */
const MEASURED: Record<Measure, string> = {
	share: "wounds lost",
	points: "points lost",
};

interface JointAttackProps {
	/** The fight of all units that the player picked. */
	battle: Battle;
	/** What tells the target apart from others with the same name, if there are any. */
	detail?: string;
	measure: Measure;
	onOpen: () => void;
	onClear: () => void;
}

/** The units that the player picked to attack a target together, with what's left of it, which opens as one fight. */
export function JointAttack({
	battle,
	detail,
	measure,
	onOpen,
	onClear,
}: JointAttackProps) {
	const attacks = useMemo(() => getAttacks(battle), [battle]);
	const { analysis } = useSequence(attacks);
	const { defender } = battle;
	if (!defender) return null;
	const total = analysis?.sequence.total;
	const figures = [
		{
			label: MEASURED[measure],
			value: total && formatDestroyed(getDestroyed(defender, total), measure),
		},
		{ label: "destroyed", value: total && formatChance(total.destroyed) },
	];
	return (
		<section
			aria-label="Attack together"
			className="flex animate-in items-center gap-x-5 gap-y-3 border-t bg-card px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] duration-200 fade-in slide-in-from-bottom-4 motion-reduce:animate-none max-sm:flex-wrap sm:px-5"
		>
			<div
				aria-live="polite"
				className="flex min-w-0 flex-1 items-center gap-4 max-sm:basis-full sm:gap-5"
			>
				<div className="min-w-0 flex-1 text-sm leading-4.5">
					<p className="truncate font-medium">{nameAttackers(attacks)}</p>
					<p className="truncate text-muted-foreground">
						{[
							describeTypes(attacks),
							`against ${getUnitName(defender)}`,
							detail,
						]
							.filter(Boolean)
							.join(" · ")}
					</p>
				</div>
				<dl
					className={cn(
						"flex shrink-0 gap-4 transition-opacity duration-300 sm:gap-5",
						// Like the results of a fight, the numbers fade if newer ones take long.
						analysis?.attacks !== attacks && "opacity-50 delay-300",
					)}
				>
					{figures.map(({ label, value }) => (
						<div
							key={label}
							className="flex flex-col-reverse gap-1 max-[22rem]:first:hidden"
						>
							<dt className="text-xs leading-tight text-muted-foreground">
								{label}
							</dt>
							<dd className="text-lg leading-none font-semibold">
								{value ?? "–"}
							</dd>
						</div>
					))}
				</dl>
			</div>
			<div className="flex gap-2 max-sm:flex-1">
				<Button variant="ghost" onClick={onClear}>
					Clear
				</Button>
				<Button onClick={onOpen} className="max-sm:flex-1">
					Open the fight
				</Button>
			</div>
		</section>
	);
}
