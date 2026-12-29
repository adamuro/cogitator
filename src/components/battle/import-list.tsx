"use client";

import { FileUp, Import, LoaderCircle } from "lucide-react";
import {
	type ReactNode,
	type RefObject,
	useEffect,
	useEffectEvent,
	useRef,
	useState,
} from "react";
import type { Catalogue } from "@/catalogue/types";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { useCatalogue, useLoadDetails } from "@/hooks/catalogue";
import { useImportedLists } from "@/hooks/imported-lists";
import { isTouchScreen } from "@/lib/touch";
import { cn } from "@/lib/utils";
import {
	findSame,
	ImportError,
	importPasted,
	readFile,
	toStoredList,
} from "@/lists/import";
import type { StoredList } from "@/lists/stored";

/** The files that list builders save: rosters of BattleScribe and New Recruit, the JSON of New Recruit, and text. */
const FILE_TYPES = ".ros,.rosz,.json,.txt";

interface ImportListProps {
	/** Called once the list is one of the player's own, or with the same one if they had it already. */
	onImport: (list: StoredList) => void;
	/** The button that opens it, where it isn't the one of the unit browser. */
	children?: ReactNode;
	/** Whether it's open, where something else than a button of its own opens it, such as an option of a menu. */
	isOpen?: boolean;
	onOpenChange?: (isOpen: boolean) => void;
}

/**
 * The button that imports an army list: pasted, by a code of Yellowscribe or a link that another player shared, or from a
 * file that the player chooses or drops anywhere on the page. What's pasted into the empty box is imported at once.
 */
export function ImportList({
	onImport,
	children,
	isOpen: isOpenElsewhere,
	onOpenChange,
}: ImportListProps) {
	const { data: catalogue } = useCatalogue();
	const loadDetails = useLoadDetails();
	const { lists, shared, add } = useImportedLists();
	const [isOpenHere, setIsOpenHere] = useState(false);
	const isOpen = isOpenElsewhere ?? isOpenHere;
	const setIsOpen = onOpenChange ?? setIsOpenHere;
	const [text, setText] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [isReading, setIsReading] = useState(false);
	const [isDragging, setIsDragging] = useState(false);
	const fileInput = useRef<HTMLInputElement>(null);

	async function importList(
		read: (catalogue: Catalogue) => Promise<StoredList>,
	) {
		if (!catalogue || isReading) return;
		setIsReading(true);
		setError(null);
		try {
			const imported = await read(catalogue);
			const same =
				lists.length > 0
					? findSame(imported, lists, catalogue, await loadDetails())
					: undefined;
			const list = same ?? imported;
			setIsOpen(false);
			setText("");
			// Importing the list of a link keeps it.
			if (!same || same === shared) add(list);
			onImport(list);
		} catch (caught) {
			setError(
				caught instanceof ImportError
					? caught.message
					: "This isn't a list that Cogitator can read.",
			);
		} finally {
			setIsReading(false);
		}
	}

	const importText = (pasted: string) =>
		void importList((catalogue) => importPasted(pasted, catalogue));
	const importFile = (file: File | undefined) => {
		if (!file) return;
		void importList(async (catalogue) =>
			toStoredList(await readFile(file), catalogue),
		);
	};
	const onDrop = useEffectEvent((event: DragEvent) => {
		if (!hasFiles(event)) return;
		event.preventDefault();
		setIsDragging(false);
		importFile(event.dataTransfer?.files[0]);
	});

	// A file dropped anywhere while the dialog is open is imported, rather than opened by the browser in place of the app.
	useEffect(() => {
		if (!isOpen) return;
		const onDragOver = (event: DragEvent) => {
			if (!hasFiles(event)) return;
			event.preventDefault();
			setIsDragging(true);
		};
		const onDragLeave = (event: DragEvent) => {
			if (event.relatedTarget === null) setIsDragging(false);
		};
		window.addEventListener("dragover", onDragOver);
		window.addEventListener("dragleave", onDragLeave);
		window.addEventListener("drop", onDrop);
		return () => {
			window.removeEventListener("dragover", onDragOver);
			window.removeEventListener("dragleave", onDragLeave);
			window.removeEventListener("drop", onDrop);
			setIsDragging(false);
		};
	}, [isOpen]);

	return (
		<Dialog
			open={isOpen}
			onOpenChange={(open) => {
				setIsOpen(open);
				setError(null);
			}}
		>
			{isOpenElsewhere === undefined && (
				<DialogTrigger asChild>
					{children ?? (
						<Button variant="ghost" aria-label="Import an army list">
							<Import />
							<span className="hidden sm:block">Import list</span>
						</Button>
					)}
				</DialogTrigger>
			)}
			<DialogContent className="gap-3 bg-card sm:max-w-xl">
				<DialogTitle>Import a list</DialogTitle>
				<DialogDescription>
					From the Warhammer 40,000 app, New Recruit, ListForge, BattleScribe or
					Yellowscribe.
				</DialogDescription>
				<textarea
					value={text}
					aria-label="The list, a link to one, or a Yellowscribe code"
					placeholder="Paste the list, a link to one, or a Yellowscribe code"
					spellCheck={false}
					onChange={(event) => setText(event.target.value)}
					onPaste={(event) => {
						const pasted = event.clipboardData.getData("text");
						if (text.trim() || !pasted.trim()) return;
						// Set here, so that the box is empty again once the list is in.
						event.preventDefault();
						setText(pasted);
						importText(pasted);
					}}
					className={cn(
						"mt-1 min-h-48 w-full resize-y rounded-lg border bg-muted px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:text-base",
						isDragging && "ring-2 ring-primary",
					)}
				/>
				{error && (
					<p role="alert" className="text-sm text-pretty">
						{error}
					</p>
				)}
				<div className="flex flex-wrap justify-between gap-2">
					<Button
						variant="secondary"
						disabled={isReading}
						onClick={() => fileInput.current?.click()}
					>
						<FileUp />
						Choose a file
					</Button>
					<Button
						disabled={!catalogue || !text.trim() || isReading}
						onClick={() => importText(text)}
					>
						{isReading && <LoaderCircle className="animate-spin" />}
						Import
					</Button>
				</div>
				<FileInput ref={fileInput} onChoose={importFile} />
			</DialogContent>
		</Dialog>
	);
}

interface FileInputProps {
	ref: RefObject<HTMLInputElement | null>;
	onChoose: (file: File | undefined) => void;
}

/**
 * Asks the browser for a file once it's clicked, which a button does. Phones and tablets offer every file: iPhones and
 * iPads don't know the types of rosters, and would only let the player choose the other ones.
 */
function FileInput({ ref, onChoose }: FileInputProps) {
	return (
		<input
			ref={ref}
			type="file"
			accept={isTouchScreen() ? undefined : FILE_TYPES}
			tabIndex={-1}
			className="hidden"
			onChange={(event) => {
				onChoose(event.target.files?.[0]);
				// The same file can be chosen again, once it's changed.
				event.target.value = "";
			}}
		/>
	);
}

/** Whether the player drags files, rather than text. */
function hasFiles(event: DragEvent): boolean {
	return event.dataTransfer?.types.includes("Files") ?? false;
}
