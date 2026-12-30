"use client";

import { QrCode as QrCodeIcon, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogTitle,
	DialogTrigger,
	focusDialog,
} from "@/components/ui/dialog";
import { QrCode } from "@/components/ui/qr-code";

interface ListCodeProps {
	/** What the list is called. */
	name: string;
	/** Makes the address of the link to the list, or null until its names have been looked up. */
	getPath: (() => string) | null;
}

/**
 * Shows the link to a list as a QR code, for the camera of another phone, such as that of the opponent at the table. All
 * of the list is in it, so it also works while only the other phone has a connection.
 */
export function ListCode({ name, getPath }: ListCodeProps) {
	return (
		<Dialog>
			<DialogTrigger asChild>
				<Button
					variant="ghost"
					size="icon"
					title="QR code"
					aria-label={`QR code of ${name}`}
					disabled={!getPath}
				>
					<QrCodeIcon />
				</Button>
			</DialogTrigger>
			<DialogContent
				showCloseButton={false}
				onOpenAutoFocus={focusDialog}
				className="grid-cols-1 justify-items-center gap-3 bg-card p-4 outline-none sm:max-w-md sm:p-5"
			>
				<div className="flex w-full items-center justify-between gap-2">
					<DialogTitle className="truncate leading-tight">
						<span className="sr-only">QR code of </span>
						{name}
					</DialogTitle>
					<DialogClose asChild>
						<Button
							variant="ghost"
							size="icon"
							aria-label="Close"
							className="-my-1.5 -mr-2"
						>
							<X />
						</Button>
					</DialogClose>
				</div>
				{getPath && (
					<QrCode
						text={window.location.origin + getPath()}
						label={`Link to ${name}`}
						// All of it fits on phones that are held sideways too.
						className="w-full max-w-[calc(100dvh-10rem)]"
					/>
				)}
				<DialogDescription className="text-center text-pretty">
					Scan it with another phone to open the list.
				</DialogDescription>
			</DialogContent>
		</Dialog>
	);
}
