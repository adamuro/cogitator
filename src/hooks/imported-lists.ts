import { useMemo, useSyncExternalStore } from "react";
import type { Detachment } from "@/catalogue/types";
import { LISTS_KEY } from "@/lib/storage";
import { type ImportedList, matchList } from "@/lists/match";
import {
	addList,
	parseStoredLists,
	restoreList,
	type StoredList,
} from "@/lists/stored";
import { useCatalogue, useDetachmentsById, useDetails } from "./catalogue";

const NO_LISTS: StoredList[] = [];

/** Everything that shows the lists, which hears about each change. */
const listeners = new Set<() => void>();

/** The lists as they were last read or changed. They stay until the page is closed where the browser can't keep them. */
let cache: StoredList[] | undefined;

function getLists(): StoredList[] {
	if (!cache) {
		try {
			const stored = localStorage.getItem(LISTS_KEY);
			cache = parseStoredLists(stored ? JSON.parse(stored) : null);
		} catch {
			cache = NO_LISTS;
		}
	}
	return cache;
}

function setLists(lists: StoredList[]) {
	cache = lists;
	try {
		localStorage.setItem(LISTS_KEY, JSON.stringify(lists));
	} catch {
		// Storage can be full or blocked. The lists then last until the page is closed.
	}
	for (const listener of listeners) listener();
}

/** Another tab of the app changed the lists. */
function onStorage(event: StorageEvent) {
	if (event.key !== LISTS_KEY && event.key !== null) return;
	cache = undefined;
	for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
	if (listeners.size === 0) window.addEventListener("storage", onStorage);
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
		if (listeners.size === 0) window.removeEventListener("storage", onStorage);
	};
}

/** The army lists that the player imported, newest first, which only the browser keeps. */
export function useImportedLists() {
	const lists = useSyncExternalStore(subscribe, getLists, () => NO_LISTS);
	return {
		lists,
		add: (list: StoredList) => setLists(addList(getLists(), list)),
		remove: (id: string) =>
			setLists(getLists().filter((list) => list.id !== id)),
		/** Puts a deleted list back where it was. */
		restore: (list: StoredList, index: number) =>
			setLists(restoreList(getLists(), list, index)),
	};
}

/** A list whose names were looked up in the catalogue, with the detachments that come with its units. */
export interface MatchedList {
	list: ImportedList;
	detachments: Detachment[];
}

/**
 * Looks the names of an imported list up in the catalogue, once that's loaded, and the full profiles too, which say
 * which wargear changes no fight. If those fail to load, the list does without them.
 * @param stored Undefined if no list is open.
 * @returns Undefined until the list can be looked up.
 */
export function useMatchedList(
	stored: StoredList | undefined,
): MatchedList | undefined {
	const { data: catalogue } = useCatalogue();
	const details = useDetails(stored !== undefined);
	const byId = useDetachmentsById();
	const isReady = details.data !== undefined || details.isError;
	return useMemo(() => {
		if (!stored || !catalogue || !isReady) return undefined;
		const list = matchList(stored.list, catalogue, details.data);
		const detachments = list.detachments.flatMap((id) => byId.get(id) ?? []);
		return { list, detachments };
	}, [stored, catalogue, isReady, details.data, byId]);
}
