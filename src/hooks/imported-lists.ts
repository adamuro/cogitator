import { useSyncExternalStore } from "react";
import { LISTS_KEY } from "@/lib/storage";
import {
	addList,
	parseStoredLists,
	restoreList,
	type StoredList,
} from "@/lists/stored";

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
