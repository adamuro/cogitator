"use client";

import * as SheetPrimitive from "@radix-ui/react-dialog";
import type * as React from "react";

import { useIsNeeded, useWindow, WindowContext } from "@/hooks/back";
import { cn } from "@/lib/utils";

/** A panel that slides in from the left edge, over the page, such as a menu on phones. Going back closes it. */
function Sheet(props: React.ComponentProps<typeof SheetPrimitive.Root>) {
	const window = useWindow(props);
	return (
		<WindowContext value={window.depth}>
			<SheetPrimitive.Root data-slot="sheet" {...props} {...window.root} />
		</WindowContext>
	);
}

function SheetTrigger(
	props: React.ComponentProps<typeof SheetPrimitive.Trigger>,
) {
	return <SheetPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetClose(props: React.ComponentProps<typeof SheetPrimitive.Close>) {
	return <SheetPrimitive.Close data-slot="sheet-close" {...props} />;
}

function SheetContent({
	className,
	children,
	...props
}: React.ComponentProps<typeof SheetPrimitive.Content>) {
	if (!useIsNeeded()) return null;
	return (
		<SheetPrimitive.Portal>
			{/* It takes as long as the panel to close. A press on the page before the panel is gone would count as one outside it,
				which closes it again if the press opened it. */}
			<SheetPrimitive.Overlay
				data-slot="sheet-overlay"
				className="fixed inset-0 z-50 bg-black/60 duration-200 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
			/>
			<SheetPrimitive.Content
				data-slot="sheet-content"
				className={cn(
					"fixed inset-y-0 left-0 z-50 flex h-dvh w-[min(24rem,88vw)] flex-col border-r bg-background shadow-lg duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:animate-in data-[state=open]:slide-in-from-left",
					className,
				)}
				{...props}
			>
				{children}
			</SheetPrimitive.Content>
		</SheetPrimitive.Portal>
	);
}

function SheetTitle(props: React.ComponentProps<typeof SheetPrimitive.Title>) {
	return <SheetPrimitive.Title data-slot="sheet-title" {...props} />;
}

function SheetDescription(
	props: React.ComponentProps<typeof SheetPrimitive.Description>,
) {
	return (
		<SheetPrimitive.Description data-slot="sheet-description" {...props} />
	);
}

export {
	Sheet,
	SheetClose,
	SheetContent,
	SheetDescription,
	SheetTitle,
	SheetTrigger,
};
