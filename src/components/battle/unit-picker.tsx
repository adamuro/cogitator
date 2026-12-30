"use client";

import { type ComponentProps, type ReactNode, useState } from "react";
import type { RecentUnit } from "@/battle/recent";
import type { SavedFight } from "@/battle/saved";
import { type Place, visit } from "@/battle/steps";
import type { BattleDetachment, BattleUnit, Side } from "@/battle/types";
import {
	Dialog,
	DialogContent,
	DialogTitle,
	DialogTrigger,
	focusDialog,
} from "@/components/ui/dialog";
import { keepOpenForToasts } from "@/components/ui/toast";
import { useBack } from "@/hooks/back";
import { startTrail, stepBack } from "@/lib/trail";
import { type FightingUnit, UnitBrowser } from "./unit-browser";

interface UnitPickerProps {
	title: string;
	side: Side;
	army?: string;
	/** The id of the datasheet that's chosen already. */
	chosen?: string;
	/** The units that the player used last on that side. */
	recent: RecentUnit[];
	/** The units that are in the fight already, if the new one joins them rather than taking the place of one. */
	inFight?: FightingUnit[];
	/** Called with the chosen unit, and the detachments of the list that it's from, if it's from one. */
	onSelect: (unit: BattleUnit, detachments?: BattleDetachment[]) => void;
	/** Called with the unit that the player saved earlier and chose now. */
	onOpenSaved: (saved: SavedFight) => void;
	/** The button that opens the dialog. */
	children: ReactNode;
}

export function UnitPicker({
	title,
	side,
	army,
	chosen,
	recent,
	inFight,
	onSelect,
	onOpenSaved,
	children,
}: UnitPickerProps) {
	const [isOpen, setIsOpen] = useState(false);

	return (
		<Dialog open={isOpen} onOpenChange={setIsOpen}>
			<DialogTrigger asChild>{children}</DialogTrigger>
			<DialogContent
				aria-describedby={undefined}
				showCloseButton={false}
				// Such as when the player takes back deleting a list.
				onInteractOutside={keepOpenForToasts}
				// The search takes the focus, except on touch screens.
				onOpenAutoFocus={focusDialog}
				className="flex h-[min(60rem,90dvh)] flex-col gap-0 overflow-hidden bg-card p-0 outline-none sm:max-w-[min(100rem,100%-4rem)]"
			>
				<DialogTitle className="sr-only">{title}</DialogTitle>
				<Units
					side={side}
					army={army}
					chosen={chosen}
					recent={recent}
					inFight={inFight?.map((unit) => ({
						...unit,
						onSelect: () => {
							unit.onSelect();
							setIsOpen(false);
						},
					}))}
					onSelect={(unit, detachments) => {
						onSelect(unit, detachments);
						setIsOpen(false);
					}}
					onOpenSaved={(saved) => {
						onOpenSaved(saved);
						setIsOpen(false);
					}}
					onClose={() => setIsOpen(false)}
				/>
			</DialogContent>
		</Dialog>
	);
}

/** The units, starting with those of an army. Going back leads through the places that the player went to. */
function Units({
	army,
	...props
}: Omit<ComponentProps<typeof UnitBrowser>, "place" | "isStart" | "onVisit"> & {
	army?: string;
}) {
	const [trail, setTrail] = useState(() => startTrail<Place>({ army }));
	useBack(trail.before.length, () => setTrail(stepBack));

	return (
		<UnitBrowser
			{...props}
			place={trail.step}
			isStart={trail.before.length === 0}
			onVisit={(place, top) =>
				setTrail(visit({ ...trail, step: { ...trail.step, top } }, place))
			}
		/>
	);
}
