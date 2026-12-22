"use client";

import { type ReactNode, useState } from "react";
import type { SavedFight } from "@/battle/saved";
import type { BattleDetachment, BattleUnit, Side } from "@/battle/types";
import {
	Dialog,
	DialogContent,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { keepOpenForToasts } from "@/components/ui/toast";
import { type FightingUnit, UnitBrowser } from "./unit-browser";

interface UnitPickerProps {
	title: string;
	side: Side;
	army?: string;
	/** The id of the datasheet that's chosen already. */
	chosen?: string;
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
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					if (event.currentTarget instanceof HTMLElement) {
						event.currentTarget.focus();
					}
				}}
				className="flex h-[min(60rem,90dvh)] flex-col gap-0 overflow-hidden bg-card p-0 outline-none sm:max-w-[min(100rem,100%-4rem)]"
			>
				<DialogTitle className="sr-only">{title}</DialogTitle>
				<UnitBrowser
					side={side}
					army={army}
					chosen={chosen}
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
