"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import type { Detachment } from "@/catalogue/types";
import { ACCOUNT_LISTS_KEY, LISTS_KEY } from "@/lib/storage";
import { type ImportedList, matchList } from "@/lists/match";
import { mergeLists, parseStoredLists, type StoredList } from "@/lists/stored";
import { useTRPC } from "@/trpc/react";
import { useCatalogue, useDetachmentsById, useDetails } from "./catalogue";
import { useOnline } from "./online";
import { useSession } from "./session";

/** The army lists that the player imported, wherever they're kept. */
interface ImportedLists {
	/** Newest first. */
	lists: StoredList[];
	/** Puts a list first, or back where it was if the player deleted it and took that back. */
	add: (list: StoredList) => void;
	remove: (id: string) => void;
	/** Whether the player can delete a list. Those in their account can't be deleted while it can't be reached. */
	canRemove: (id: string) => boolean;
}

const NO_LISTS: StoredList[] = [];

/** Everything that shows the lists in the browser, which hears about each change. */
const listeners = new Set<() => void>();

/**
 * The lists in the browser as they were last read or changed. They stay until the page is closed where the browser
 * can't keep them.
 */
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

/** The lists that the browser keeps, which other tabs can change too. */
function useBrowserLists(): StoredList[] {
	return useSyncExternalStore(subscribe, getLists, () => NO_LISTS);
}

function addToBrowser(list: StoredList) {
	setLists(mergeLists(getLists(), [list]));
}

function removeFromBrowser(ids: string[]) {
	const lists = getLists();
	const left = lists.filter(({ id }) => !ids.includes(id));
	if (left.length < lists.length) setLists(left);
}

const ImportedListsContext = createContext<ImportedLists | null>(null);

/** The army lists that the player imported, newest first. */
export function useImportedLists(): ImportedLists {
	const lists = useContext(ImportedListsContext);
	if (!lists) throw new Error("The lists need an ImportedListsProvider.");
	return lists;
}

interface ImportedListsProviderProps {
	/** Whether players can sign in. Without a way to, the lists are only kept in the browser. */
	canSignIn: boolean;
	children: ReactNode;
}

/** Keeps the lists in the player's account once they've signed in, and in the browser until then. */
export function ImportedListsProvider({
	canSignIn,
	children,
}: ImportedListsProviderProps) {
	// Asking who's signed in only makes sense once there's a way to sign in.
	return canSignIn ? (
		<AccountLists>{children}</AccountLists>
	) : (
		<BrowserLists>{children}</BrowserLists>
	);
}

function BrowserLists({ children }: { children: ReactNode }) {
	const lists = useBrowserLists();
	const value = useMemo(
		(): ImportedLists => ({
			lists,
			add: addToBrowser,
			remove: (id) => removeFromBrowser([id]),
			canRemove: () => true,
		}),
		[lists],
	);
	return (
		<ImportedListsContext.Provider value={value}>
			{children}
		</ImportedListsContext.Provider>
	);
}

/** The changes to the lists in an account go to it one after the other, so that undoing one comes after it. */
const IN_TURN = { id: "imported-lists" };

/**
 * The player's account keeps their lists once they've signed in. Each list goes to the browser first, and from there
 * to the account as soon as it can take it: those imported before the player signed in, and those imported or taken
 * back since, also without a connection. While the account can't be reached, the lists that it had when it last could
 * be are on show.
 */
function AccountLists({ children }: { children: ReactNode }) {
	const { session, isPending, isRemembered } = useSession();
	const isSignedIn = Boolean(session);
	const isOnline = useOnline();
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const { data: account } = useQuery(
		trpc.lists.list.queryOptions(undefined, {
			enabled: isSignedIn && !isRemembered,
		}),
	);
	const kept = useKeptLists(account, !isPending && !session);
	const waiting = useBrowserLists();
	/** The lists that the player deleted on this page, which a change on its way to the account mustn't bring back. */
	const [deleted, setDeleted] = useState<ReadonlySet<string>>(new Set());
	const canChange =
		isSignedIn && !isRemembered && isOnline && account !== undefined;
	/** What was sent last, so that the same lists aren't sent again while the account's lists catch up. */
	const attempt = useRef<string | null>(null);

	const { mutate: send } = useMutation(
		trpc.lists.save.mutationOptions({
			scope: IN_TURN,
			onMutate: () =>
				queryClient.cancelQueries({ queryKey: trpc.lists.list.queryKey() }),
			onSuccess: (saved, { lists: sent }) => {
				queryClient.setQueryData(trpc.lists.list.queryKey(), saved);
				// The account leaves out lists that are the same as newer ones, and those too old to keep, which then leave the
				// browser too. Those that it kept leave once they're on show from the account, so that they never go missing.
				const ids = new Set(saved.map(({ id }) => id));
				removeFromBrowser(sent.flatMap(({ id }) => (ids.has(id) ? [] : id)));
			},
			// Lists can be sent again once these are in, such as one that the player deletes and takes back once more, and
			// with the next change if they didn't get there.
			onSettled: () => {
				attempt.current = null;
			},
		}),
	);
	// A list is gone as soon as the player deletes it, and back if that didn't work.
	const { mutate: removeFromAccount } = useMutation(
		trpc.lists.remove.mutationOptions({
			scope: IN_TURN,
			onMutate: async ({ id }) => {
				const listKey = trpc.lists.list.queryKey();
				await queryClient.cancelQueries({ queryKey: listKey });
				queryClient.setQueryData(listKey, (lists) =>
					lists?.filter((list) => list.id !== id),
				);
			},
			onError: (_error, { id }) => {
				setDeleted((ids) => without(ids, id));
				void queryClient.invalidateQueries({
					queryKey: trpc.lists.list.queryKey(),
				});
			},
		}),
	);
	// The lists in the browser go to the account.
	useEffect(() => {
		if (!canChange) return;
		const had = new Set(account.map(({ id }) => id));
		removeFromBrowser(waiting.flatMap(({ id }) => (had.has(id) ? id : [])));
		const sending = waiting.filter(({ id }) => !had.has(id));
		const sent = sending.map(({ id }) => id).join();
		if (sending.length === 0 || attempt.current === sent) return;
		attempt.current = sent;
		send({ lists: sending });
	}, [canChange, account, waiting, send]);

	// Another tab may have moved lists to the account, which this one then doesn't have in the browser anymore.
	useEffect(() => {
		if (!isSignedIn) return;
		const refetch = (event: StorageEvent) => {
			if (event.key === LISTS_KEY) {
				void queryClient.invalidateQueries({
					queryKey: trpc.lists.list.queryKey(),
				});
			}
		};
		window.addEventListener("storage", refetch);
		return () => window.removeEventListener("storage", refetch);
	}, [isSignedIn, queryClient, trpc]);

	const inAccount =
		account ?? (isSignedIn || isPending ? kept : undefined) ?? NO_LISTS;
	const lists = useMemo(() => {
		const isShown = ({ id }: StoredList) => !deleted.has(id);
		return mergeLists(inAccount.filter(isShown), waiting.filter(isShown));
	}, [inAccount, waiting, deleted]);

	const value: ImportedLists = {
		lists,
		add: (list) => {
			setDeleted((ids) => without(ids, list.id));
			addToBrowser(list);
		},
		remove: (id) => {
			setDeleted((ids) => new Set(ids).add(id));
			removeFromBrowser([id]);
			if (canChange) removeFromAccount({ id });
		},
		canRemove: (id) => canChange || !inAccount.some((list) => list.id === id),
	};
	return (
		<ImportedListsContext.Provider value={value}>
			{children}
		</ImportedListsContext.Provider>
	);
}

function without(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
	if (!ids.has(id)) return ids;
	const left = new Set(ids);
	left.delete(id);
	return left;
}

/**
 * The lists that the account had when it was last reached, which the browser keeps while the player is signed in.
 * Undefined until they've been read.
 * @param live The lists that the account has, once they've loaded.
 */
function useKeptLists(
	live: StoredList[] | undefined,
	isSignedOut: boolean,
): StoredList[] | undefined {
	const [kept, setKept] = useState<StoredList[]>();

	useEffect(() => {
		setKept(readKept());
	}, []);

	useEffect(() => {
		try {
			if (live) localStorage.setItem(ACCOUNT_LISTS_KEY, JSON.stringify(live));
			else if (isSignedOut) localStorage.removeItem(ACCOUNT_LISTS_KEY);
		} catch {
			// Storage can be full or blocked. The lists are then out of sight without a connection.
		}
	}, [live, isSignedOut]);

	return kept;
}

function readKept(): StoredList[] {
	try {
		const stored = localStorage.getItem(ACCOUNT_LISTS_KEY);
		return parseStoredLists(stored ? JSON.parse(stored) : null);
	} catch {
		return NO_LISTS;
	}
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
