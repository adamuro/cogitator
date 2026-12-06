"use client";

import type { BattleUnit } from "@/battle/types";
import {
	Dialog,
	DialogContent,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { type ReactNode, useState } from "react";
import { UnitBrowser } from "./unit-browser";

interface UnitPickerProps {
	title: string;
	army?: string;
	onSelect: (unit: BattleUnit) => void;
	/** The button that opens the dialog. */
	children: ReactNode;
}

export function UnitPicker({
	title,
	army,
	onSelect,
	children,
}: UnitPickerProps) {
	const [isOpen, setIsOpen] = useState(false);

	return (
		<Dialog open={isOpen} onOpenChange={setIsOpen}>
			<DialogTrigger asChild>{children}</DialogTrigger>
			<DialogContent
				aria-describedby={undefined}
				showCloseButton={false}
				className="flex h-[min(60rem,90dvh)] flex-col gap-0 overflow-hidden bg-card p-0 sm:max-w-[min(100rem,100%-4rem)]"
			>
				<DialogTitle className="sr-only">{title}</DialogTitle>
				<UnitBrowser
					army={army}
					onSelect={(unit) => {
						onSelect(unit);
						setIsOpen(false);
					}}
				/>
			</DialogContent>
		</Dialog>
	);
}
