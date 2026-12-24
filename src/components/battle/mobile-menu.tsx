"use client";

import { ArrowLeftRight, Menu, Undo2, X } from "lucide-react";
import { type ComponentProps, useState } from "react";
import { ThemeRow } from "@/components/theme-switch";
import { Button } from "@/components/ui/button";
import {
	Sheet,
	SheetClose,
	SheetContent,
	SheetTitle,
	SheetTrigger,
} from "@/components/ui/sheet";
import { keepOpenForToasts } from "@/components/ui/toast";
import { keepOpenWhileRenaming, SavedFights } from "./saved-fights";
import { ShareButton } from "./share-button";

/** The buttons of the menu fill its width, and are big enough to tap. */
const ITEM = "h-11 w-full justify-start gap-3 px-3 text-base font-normal";

interface MobileMenuProps {
	/** The way back to the fight that a link put aside, if there's one. */
	back: { label: string; title: string; onBack: () => void } | null;
	/** Swaps the attacker and the defender, once there are both. */
	onSwap: (() => void) | null;
	/** What a link to the fight needs, once there's a fight to share. */
	share: ComponentProps<typeof ShareButton> | null;
	savedFights: Omit<ComponentProps<typeof SavedFights>, "onDone">;
}

/**
 * Everything that the header has besides the account, in a menu from the left, for screens without room for all of
 * it. The saved fights are in it too, where they have more room than in a menu of their own.
 */
export function MobileMenu({
	back,
	onSwap,
	share,
	savedFights,
}: MobileMenuProps) {
	const [isOpen, setOpen] = useState(false);

	return (
		<Sheet open={isOpen} onOpenChange={setOpen}>
			<SheetTrigger asChild>
				<Button variant="ghost" size="icon-lg" aria-label="Menu">
					<Menu className="size-5" />
				</Button>
			</SheetTrigger>
			{/* All of it scrolls, rather than the saved fights in a box of their own, which suits touch screens. */}
			<SheetContent
				aria-describedby={undefined}
				onEscapeKeyDown={keepOpenWhileRenaming}
				onInteractOutside={keepOpenForToasts}
				className="overflow-y-auto"
			>
				{/* The menu closes where it opened, which stays in reach as the menu scrolls. */}
				<div className="sticky top-0 z-10 flex h-14 shrink-0 items-center border-b bg-background px-3">
					<SheetClose asChild>
						<Button variant="ghost" size="icon-lg" aria-label="Close the menu">
							<X className="size-5" />
						</Button>
					</SheetClose>
					<SheetTitle className="sr-only">Menu</SheetTitle>
				</div>
				<div className="grid shrink-0 border-b p-2">
					{back && (
						<SheetClose asChild>
							<Button
								variant="ghost"
								title={back.title}
								onClick={back.onBack}
								className={ITEM}
							>
								<Undo2 />
								<span className="truncate">{back.label}</span>
							</Button>
						</SheetClose>
					)}
					{onSwap && (
						<SheetClose asChild>
							<Button variant="ghost" onClick={onSwap} className={ITEM}>
								<ArrowLeftRight />
								Swap sides
							</Button>
						</SheetClose>
					)}
					{/* It stays open, so that it can say that the link was copied. */}
					{share && <ShareButton {...share} className={ITEM} />}
					{/* Here too, so that the player sees the colours change. */}
					<ThemeRow className={ITEM} />
				</div>
				<h2 className="px-3 pt-4 text-sm font-medium">Saved fights</h2>
				<SavedFights
					{...savedFights}
					onDone={() => setOpen(false)}
					className="flex-none"
				/>
			</SheetContent>
		</Sheet>
	);
}
