"use client";

import { type ReactNode, useState } from "react";
import type { SavedFight } from "@/battle/saved";
import type { BattleUnit, Side } from "@/battle/types";
import {
	Dialog,
	DialogContent,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { UnitBrowser } from "./unit-browser";

interface UnitPickerProps {
	title: string;
	side: Side;
	army?: string;
	/** The id of the datasheet that's chosen already. */
	chosen?: string;
	onSelect: (unit: BattleUnit) => void;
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
					onSelect={(unit) => {
						onSelect(unit);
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
