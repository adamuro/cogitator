"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	createContext,
	type ReactNode,
	startTransition,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import type { Detachment } from "@/catalogue/types";
import { ACCOUNT_LISTS_KEY, LISTS_KEY, SHARED_LIST_KEY } from "@/lib/storage";
import { type ImportedList, matchList } from "@/lists/match";
import {
	mergeLists,
	parseStoredLists,
	renameList,
	type StoredList,
	toListName,
} from "@/lists/stored";
import { useTRPC } from "@/trpc/react";
import { useCatalogue, useDetachmentsById, useDetails } from "./catalogue";
import { useOnline } from "./online";
import { useSession } from "./session";

/** The army lists that the player imported, wherever they're kept. */
interface OwnLists {
	/** Newest first. */
	lists: StoredList[];
	/** Where the lists are kept, or null until it's known whether the player is signed in. */
	place: "browser" | "account" | null;
	/** Puts a list first, or back where it was if the player deleted it and took that back. */
	add: (list: StoredList) => void;
	/** Gives a list the name that the player typed. One with nothing in it leaves the list as it was. */
	rename: (id: string, name: string) => void;
	remove: (id: string) => void;
	/**
	 * Whether the player can rename or delete a list. Those in their account can't be changed while it can't be
	 * reached.
	 */
	canChange: (id: string) => boolean;
}

/** The player's own lists, and before them that of a link that they opened, which works like the others meanwhile. */
interface ImportedLists extends OwnLists {
	/** The list of a link, which isn't kept unless the player adds it. Null without one. */
	shared: StoredList | null;
	/** Puts the list of a link before the others, until the player adds it or closes the tab, or opens another one. */
	showShared: (list: StoredList) => void;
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
	cache ??= readLists(LISTS_KEY);
	return cache;
}

function readLists(
	key: typeof LISTS_KEY | typeof ACCOUNT_LISTS_KEY,
): StoredList[] {
	try {
		const stored = localStorage.getItem(key);
		const lists = parseStoredLists(stored ? JSON.parse(stored) : null);
		// Without any, they're the same ones as before they were read, so that nothing on the page changes.
		return lists.length > 0 ? lists : NO_LISTS;
	} catch {
		return NO_LISTS;
	}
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

function renameInBrowser(id: string, name: string) {
	const lists = getLists();
	const renamed = renameList(lists, id, name);
	if (renamed !== lists) setLists(renamed);
}

function removeFromBrowser(ids: string[]) {
	const lists = getLists();
	const left = lists.filter(({ id }) => !ids.includes(id));
	if (left.length < lists.length) setLists(left);
}

const OwnListsContext = createContext<OwnLists | null>(null);
const ImportedListsContext = createContext<ImportedLists | null>(null);

/** The army lists that the player imported, newest first, after that of a link that they opened. */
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
	const lists = <SharedLists>{children}</SharedLists>;
	// Asking who's signed in only makes sense once there's a way to sign in.
	return canSignIn ? (
		<AccountLists>{lists}</AccountLists>
	) : (
		<BrowserLists>{lists}</BrowserLists>
	);
}

function BrowserLists({ children }: { children: ReactNode }) {
	const lists = useBrowserLists();
	const value = useMemo(
		(): OwnLists => ({
			lists,
			place: "browser",
			add: addToBrowser,
			rename: renameInBrowser,
			remove: (id) => removeFromBrowser([id]),
			canChange: () => true,
		}),
		[lists],
	);
	return <OwnListsContext value={value}>{children}</OwnListsContext>;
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
	/** The names on their way to the account, in the order that the player gave them. */
	const [renames, setRenames] = useState<Pick<StoredList, "id" | "name">[]>([]);
	/** The lists in the account, or those that it had when it was last reached, with the names on their way to it. */
	const inAccount = useMemo(
		() =>
			renames.reduce(
				(lists, { id, name }) => renameList(lists, id, name),
				account ?? (isSignedIn || isPending ? kept : undefined) ?? NO_LISTS,
			),
		[account, kept, isSignedIn, isPending, renames],
	);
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
	// A list has its new name at once, and gets the old one back if that didn't work. The name is kept apart from the
	// account's lists until the account has it, as the answers to earlier changes still come with the old one.
	const { mutate: renameInAccount } = useMutation(
		trpc.lists.rename.mutationOptions({
			scope: IN_TURN,
			onMutate: (rename) => setRenames((all) => [...all, rename]),
			onSuccess: async (_data, { id, name }) => {
				const listKey = trpc.lists.list.queryKey();
				await queryClient.cancelQueries({ queryKey: listKey });
				queryClient.setQueryData(
					listKey,
					(lists) => lists && renameList(lists, id, name),
				);
			},
			onSettled: (_data, _error, rename) =>
				setRenames((all) => all.filter((other) => other !== rename)),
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
		const had = new Map(inAccount.map((list) => [list.id, list]));
		// One that the player renamed on its way there gets the new name there too.
		for (const { id, name } of waiting) {
			const there = had.get(id);
			if (there && there.name !== name) renameInAccount({ id, name });
		}
		removeFromBrowser(waiting.flatMap(({ id }) => (had.has(id) ? id : [])));
		const sending = waiting.filter(({ id }) => !had.has(id));
		const sent = sending.map(({ id }) => id).join();
		if (sending.length === 0 || attempt.current === sent) return;
		attempt.current = sent;
		send({ lists: sending });
	}, [canChange, inAccount, waiting, send, renameInAccount]);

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

	// One that just got to the account still has its name from the browser, which the player can have changed since.
	const lists = useMemo(() => {
		const isShown = ({ id }: StoredList) => !deleted.has(id);
		return mergeLists(waiting.filter(isShown), inAccount.filter(isShown));
	}, [inAccount, waiting, deleted]);

	const place = isPending ? null : isSignedIn ? "account" : "browser";
	const value = useMemo(
		(): OwnLists => ({
			lists,
			place,
			add: (list) => {
				setDeleted((ids) => without(ids, list.id));
				// The account can still be about to delete a list that the player takes back, so it's sent again even if the
				// account has it.
				attempt.current = null;
				queryClient.setQueryData(trpc.lists.list.queryKey(), (lists) =>
					lists?.filter(({ id }) => id !== list.id),
				);
				addToBrowser(list);
			},
			// One on its way to the account is renamed in the browser too, which the account then catches up with.
			rename: (id, name) => {
				renameInBrowser(id, name);
				const renamed = toListName(name);
				const there = inAccount.find((list) => list.id === id);
				if (canChange && renamed && there && there.name !== renamed) {
					renameInAccount({ id, name: renamed });
				}
			},
			remove: (id) => {
				setDeleted((ids) => new Set(ids).add(id));
				removeFromBrowser([id]);
				if (canChange) removeFromAccount({ id });
			},
			canChange: (id) => canChange || !inAccount.some((list) => list.id === id),
		}),
		[
			lists,
			place,
			inAccount,
			canChange,
			renameInAccount,
			removeFromAccount,
			queryClient,
			trpc,
		],
	);
	return <OwnListsContext value={value}>{children}</OwnListsContext>;
}

/**
 * Puts the list of a link before the player's own ones, so that they can use it everywhere without keeping it. Phones can
 * load the tab again at any time, such as after the player looked at another app, so the browser remembers it until then.
 */
function SharedLists({ children }: { children: ReactNode }) {
	const own = useContext(OwnListsContext);
	if (!own) throw new Error("The list of a link goes with the player's own.");
	const [linked, setLinked] = useState<StoredList | null>(null);

	useEffect(() => {
		const kept = readSharedList();
		// The one of the link that the page was opened with can be there already.
		if (kept) startTransition(() => setLinked((list) => list ?? kept));
	}, []);

	const value = useMemo((): ImportedLists => {
		// Players who have it already, such as those who shared it with another device of theirs, get their own one, which
		// can be some time after the link has opened, once the lists of their account have loaded.
		const isKept = own.lists.some(({ id }) => id === linked?.id);
		const shared = isKept ? null : linked;
		const show = (list: StoredList | null) => {
			setLinked(list);
			keepSharedList(list);
		};
		return {
			...own,
			lists: shared ? [shared, ...own.lists] : own.lists,
			shared,
			showShared: show,
			add: (list) => {
				if (list.id === linked?.id) show(null);
				own.add(list);
			},
			rename: (id, name) => {
				if (id !== shared?.id) return own.rename(id, name);
				const [renamed] = renameList([shared], id, name);
				if (renamed) show(renamed);
			},
			remove: (id) => {
				if (id === linked?.id) show(null);
				if (id !== shared?.id) own.remove(id);
			},
			canChange: (id) => id === shared?.id || own.canChange(id),
		};
	}, [own, linked]);
	return <ImportedListsContext value={value}>{children}</ImportedListsContext>;
}

function readSharedList(): StoredList | null {
	try {
		const kept = sessionStorage.getItem(SHARED_LIST_KEY);
		return parseStoredLists(kept ? [JSON.parse(kept)] : null)[0] ?? null;
	} catch {
		return null;
	}
}

function keepSharedList(list: StoredList | null) {
	try {
		if (list) sessionStorage.setItem(SHARED_LIST_KEY, JSON.stringify(list));
		else sessionStorage.removeItem(SHARED_LIST_KEY);
	} catch {
		// Storage can be full or blocked. The list then lasts until the page is closed.
	}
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
		const read = readLists(ACCOUNT_LISTS_KEY);
		startTransition(() => setKept(read));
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
