"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	createContext,
	type ReactNode,
	startTransition,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import {
	addSavedFight,
	findChangedFight,
	findSavedFight,
	getKind,
	getOfKind,
	planMove,
	readSavedFights,
	renameSavedFight,
	replaceSavedFight,
	restoreSavedFight,
	type SavedFight,
	type SavedKind,
	toName,
} from "@/battle/saved";
import type { SharedFight } from "@/battle/share";
import { MAX_BROWSER_FIGHTS, MAX_SAVED_FIGHTS } from "@/lib/saved-fights";
import {
	ACCOUNT_FIGHTS_KEY,
	LAST_SAVED_KEYS,
	SAVED_KEY,
	SAVING_KEY,
} from "@/lib/storage";
import { useTRPC } from "@/trpc/react";
import { useOnline } from "./online";
import { useSession } from "./session";
import { useStoredState } from "./stored-state";

/** How saving a fight went: "full" when there's no room for another one. */
export type SaveResult = "saved" | "full" | "failed";

/** How saving a fight went, with the fight once it's saved. */
export type SaveOutcome =
	| { result: "saved"; saved: SavedFight }
	| { result: Exclude<SaveResult, "saved"> };

/** The changes to the fights in an account go to it one after the other, so that undoing one comes after it. */
const IN_TURN = { id: "saved-fights" };

interface SavedFights {
	/** Where the fights are kept, or null until it's known whether the player is signed in. */
	place: "browser" | "account" | null;
	/** How many fights of each kind fit there. */
	max: number;
	/** The fights of every kind, newest first. Undefined until they've loaded. */
	fights: SavedFight[] | undefined;
	/** Whether the fights couldn't be loaded. */
	isFailed: boolean;
	/**
	 * Whether the fights can only be opened, since the account can't be reached. They're then the ones that it had when
	 * it last could be.
	 */
	isReadOnly: boolean;
	save: (name: string, fight: SharedFight) => Promise<SaveOutcome>;
	/** Saves a fight in the place of another one. */
	replace: (
		id: string,
		name: string,
		fight: SharedFight,
	) => Promise<Exclude<SaveResult, "full">>;
	/** Gives a fight another name. A name with nothing in it changes nothing. */
	rename: (id: string, name: string) => void;
	remove: (id: string) => void;
	/** Puts back a fight that was deleted or overwritten, the way that it was. */
	restore: (fight: SavedFight) => void;
}

const LOADING: SavedFights = {
	place: null,
	max: MAX_BROWSER_FIGHTS,
	fights: undefined,
	isFailed: false,
	isReadOnly: false,
	save: async () => ({ result: "failed" }),
	replace: async () => "failed",
	rename: () => {},
	remove: () => {},
	restore: () => {},
};

const SavedFightsContext = createContext<SavedFights>(LOADING);

/**
 * The fights that the player saved, or the attackers or defenders: in their account once they've signed in, and in the
 * browser until then.
 */
export function useSavedFights(kind: SavedKind): SavedFights {
	const { fights, ...saved } = useContext(SavedFightsContext);
	const ofKind = useMemo(
		() => fights && getOfKind(fights, kind),
		[fights, kind],
	);
	return { ...saved, fights: ofKind };
}

export interface ShownFight {
	/** The saved fight that's on show, if it's one of them. */
	shown: SavedFight | undefined;
	/** The saved fight that the one on show was, before the player changed it. */
	changed: SavedFight | undefined;
}

/** The saved fight of a kind that was last on show, which the player can save their changes to. */
export interface LastShown {
	/** Its id, or null if there's none. */
	id: string | null;
	/** Remembers another one, or none, such as the one before something that the player undid. */
	set: (id: string | null) => void;
}

/**
 * Finds the fight on show among the saved ones of its kind. The last one is remembered once the player changes it, so
 * that they can save the changes to it, until it's forgotten.
 * @param fight The fight on show, the way that it's saved, or one side of it.
 */
export function useShownFight(
	kind: SavedKind,
	fight: SharedFight | null,
): [ShownFight, LastShown] {
	const { fights } = useSavedFights(kind);
	const [lastId, setLastId] = useStoredState<string | null>(
		LAST_SAVED_KEYS[kind],
		null,
	);
	const shown = findSavedFight(fights, fight);
	useEffect(() => {
		if (shown && shown.id !== lastId) setLastId(shown.id);
	});
	const changed = shown ? undefined : findChangedFight(fights, lastId, fight);
	return [
		{ shown, changed },
		{ id: lastId, set: setLastId },
	];
}

/**
 * Remembers the fight that the player wanted to save when they went to sign in, which their account then saves. It's
 * kept until the tab is closed, which the services send the player back to.
 */
export function saveAfterSignIn(name: string, fight: SharedFight) {
	try {
		const saving = addSavedFight([], name, fight);
		sessionStorage.setItem(SAVING_KEY, JSON.stringify(saving));
	} catch {
		// Without storage, the player saves it again.
	}
}

interface SavedFightsProviderProps {
	/** Whether players can sign in. Without a way to, fights are only saved in the browser. */
	canSignIn: boolean;
	children: ReactNode;
}

export function SavedFightsProvider({
	canSignIn,
	children,
}: SavedFightsProviderProps) {
	const browser = useBrowserFights();
	// Asking who's signed in only makes sense once there's a way to sign in.
	return canSignIn ? (
		<AccountFights browser={browser}>{children}</AccountFights>
	) : (
		<SavedFightsContext.Provider value={browser.saved}>
			{children}
		</SavedFightsContext.Provider>
	);
}

interface BrowserFights {
	saved: SavedFights;
	/** Leaves out fights that the account has now. */
	forget: (ids: string[]) => void;
}

/** The fights that the browser keeps, which other tabs can change too. */
function useBrowserFights(): BrowserFights {
	const [fights, setFights] = useState<SavedFight[]>();

	useEffect(() => {
		const read = () => {
			const stored = readStored(SAVED_KEY);
			startTransition(() => setFights(stored));
		};
		read();
		const readChange = (event: StorageEvent) => {
			if (event.key === SAVED_KEY || event.key === null) read();
		};
		window.addEventListener("storage", readChange);
		return () => window.removeEventListener("storage", readChange);
	}, []);

	/** Changes the fights as they're stored now, since another tab may have changed them. Returns whether it worked. */
	const change = useCallback(
		(update: (stored: SavedFight[]) => SavedFight[] | null) => {
			const next = update(readStored(SAVED_KEY));
			if (!next) return true;
			try {
				localStorage.setItem(SAVED_KEY, JSON.stringify(next));
			} catch {
				// Storage can be full or blocked.
				return false;
			}
			setFights(next);
			return true;
		},
		[],
	);

	const save = useCallback(
		async (name: string, fight: SharedFight): Promise<SaveOutcome> => {
			let isFull = false;
			let saved: SavedFight | undefined;
			const isWritten = change((stored) => {
				const ofKind = getOfKind(stored, getKind(fight));
				isFull = ofKind.length >= MAX_BROWSER_FIGHTS;
				if (isFull) return null;
				const next = addSavedFight(stored, name, fight);
				saved = next[0];
				return next;
			});
			if (isFull) return { result: "full" };
			return isWritten && saved
				? { result: "saved", saved }
				: { result: "failed" };
		},
		[change],
	);
	const replace = useCallback(
		async (id: string, name: string, fight: SharedFight) =>
			change((stored) => replaceSavedFight(stored, id, name, fight))
				? "saved"
				: "failed",
		[change],
	);
	const rename = useCallback(
		(id: string, name: string) =>
			change((stored) => renameSavedFight(stored, id, name)),
		[change],
	);
	const remove = useCallback(
		(id: string) =>
			change((stored) => stored.filter((fight) => fight.id !== id)),
		[change],
	);
	const restore = useCallback(
		(fight: SavedFight) => change((stored) => restoreSavedFight(stored, fight)),
		[change],
	);
	const forget = useCallback(
		(ids: string[]) => {
			change((stored) => stored.filter((fight) => !ids.includes(fight.id)));
			const [waiting] = readStored(SAVING_KEY);
			if (waiting && ids.includes(waiting.id)) clearSaveAfterSignIn();
		},
		[change],
	);

	return {
		saved: {
			place: "browser",
			max: MAX_BROWSER_FIGHTS,
			fights,
			isFailed: false,
			isReadOnly: false,
			save,
			replace,
			rename,
			remove,
			restore,
		},
		forget,
	};
}

/**
 * The player's account keeps their fights once they've signed in, and takes over the ones in the browser. While it
 * can't be reached, such as without a connection, the fights that it had when it last could be are on show.
 */
function AccountFights({
	browser,
	children,
}: {
	browser: BrowserFights;
	children: ReactNode;
}) {
	const { session, isPending, isRemembered } = useSession();
	const isSignedIn = Boolean(session);
	const isOnline = useOnline();
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const listKey = trpc.fights.list.queryKey();
	const list = useQuery(
		trpc.fights.list.queryOptions(undefined, {
			enabled: isSignedIn && !isRemembered,
		}),
	);
	const kept = useKeptFights(list.data, !isPending && !session);
	const isKept =
		isRemembered || (!list.data && (list.isError || list.isPaused));
	const fights = list.data ?? (isKept ? (kept ?? undefined) : undefined);
	const isReadOnly = isKept || !isOnline;

	const saving = useMutation(
		trpc.fights.save.mutationOptions({
			scope: IN_TURN,
			onSuccess: (created) => {
				const old = queryClient.getQueryData(listKey);
				if (old) queryClient.setQueryData(listKey, [created, ...old]);
				else void queryClient.invalidateQueries({ queryKey: listKey });
			},
		}),
	);
	// A fight is in the place of the old one at once, which comes back if that didn't work. An old one that comes back
	// when the player undoes the overwrite gets its place back too.
	const replacing = useMutation(
		trpc.fights.replace.mutationOptions({
			scope: IN_TURN,
			onMutate: async ({ id, name, fight, createdAt }) => {
				await queryClient.cancelQueries({ queryKey: listKey });
				const old = queryClient.getQueryData(listKey);
				queryClient.setQueryData(
					listKey,
					(fights) =>
						fights &&
						(createdAt
							? restoreSavedFight(fights, { id, name, fight, createdAt })
							: replaceSavedFight(fights, id, name, fight)),
				);
				return { old };
			},
			onError: (_error, _input, context) => {
				queryClient.setQueryData(listKey, context?.old);
				// The player may have deleted it on another device since the list loaded.
				void queryClient.invalidateQueries({ queryKey: listKey });
			},
		}),
	);
	// A fight has its new name in the list at once, and gets the old one back if that didn't work.
	const renaming = useMutation(
		trpc.fights.rename.mutationOptions({
			scope: IN_TURN,
			onMutate: async ({ id, name }) => {
				await queryClient.cancelQueries({ queryKey: listKey });
				const old = queryClient.getQueryData(listKey);
				queryClient.setQueryData(
					listKey,
					(fights) => fights && renameSavedFight(fights, id, name),
				);
				return { old };
			},
			onError: (_error, _input, context) =>
				queryClient.setQueryData(listKey, context?.old),
		}),
	);
	// A fight is gone from the list as soon as the player deletes it, and comes back if that didn't work.
	const removing = useMutation(
		trpc.fights.remove.mutationOptions({
			scope: IN_TURN,
			onMutate: async ({ id }) => {
				await queryClient.cancelQueries({ queryKey: listKey });
				const old = queryClient.getQueryData(listKey);
				queryClient.setQueryData(listKey, (fights) =>
					fights?.filter((fight) => fight.id !== id),
				);
				return { old };
			},
			onError: (_error, _input, context) =>
				queryClient.setQueryData(listKey, context?.old),
		}),
	);
	// A deleted fight is back in its place at once, with the id and the time that it had, and gone again if that didn't
	// work.
	const restoring = useMutation(
		trpc.fights.saveMany.mutationOptions({
			scope: IN_TURN,
			onMutate: async ({ fights: [restored] }) => {
				await queryClient.cancelQueries({ queryKey: listKey });
				const old = queryClient.getQueryData(listKey);
				queryClient.setQueryData(
					listKey,
					(fights) => fights && restored && restoreSavedFight(fights, restored),
				);
				return { old };
			},
			onError: (_error, _input, context) =>
				queryClient.setQueryData(listKey, context?.old),
			onSettled: () => queryClient.invalidateQueries({ queryKey: listKey }),
		}),
	);

	useMoveToAccount(isSignedIn ? list.data : undefined, browser);

	// The fight that the player wanted to save waits only while they sign in, and they're back without signing in.
	useEffect(() => {
		if (!isPending && !session) clearSaveAfterSignIn();
	}, [isPending, session]);

	async function save(name: string, fight: SharedFight): Promise<SaveOutcome> {
		// Without a connection, saving would wait for one.
		if (isReadOnly) return { result: "failed" };
		try {
			const saved = await saving.mutateAsync({ name: toName(name), fight });
			return { result: "saved", saved };
		} catch (error) {
			const isFull =
				error instanceof Error &&
				"data" in error &&
				(error.data as { code?: string } | undefined)?.code === "FORBIDDEN";
			// The player may have saved fights on another device since the list loaded.
			if (isFull) void queryClient.invalidateQueries({ queryKey: listKey });
			return { result: isFull ? "full" : "failed" };
		}
	}

	/** An overwritten fight is still in the account, and a deleted one isn't. */
	function restore(fight: SavedFight) {
		if (isReadOnly) return;
		const isThere = queryClient
			.getQueryData(listKey)
			?.some((other) => other.id === fight.id);
		if (isThere) replacing.mutate(fight);
		else restoring.mutate({ fights: [fight] });
	}

	const saved: SavedFights = isPending
		? LOADING
		: session
			? {
					place: "account",
					max: MAX_SAVED_FIGHTS,
					fights,
					isFailed: isKept ? kept === null : list.isError,
					isReadOnly,
					save,
					replace: async (id, name, fight) =>
						isReadOnly
							? "failed"
							: replacing.mutateAsync({ id, name: toName(name), fight }).then(
									() => "saved",
									() => "failed",
								),
					rename: (id, name) => {
						const renamed = toName(name);
						if (renamed && !isReadOnly) renaming.mutate({ id, name: renamed });
					},
					remove: (id) => {
						if (!isReadOnly) removing.mutate({ id });
					},
					restore,
				}
			: browser.saved;
	return (
		<SavedFightsContext.Provider value={saved}>
			{children}
		</SavedFightsContext.Provider>
	);
}

/**
 * The fights that the account had when it was last reached, which the browser keeps while the player is signed in.
 * Undefined until they've been read, and null if there are none.
 * @param live The fights that the account has, once they've loaded.
 */
function useKeptFights(
	live: SavedFight[] | undefined,
	isSignedOut: boolean,
): SavedFight[] | null | undefined {
	const [kept, setKept] = useState<SavedFight[] | null>();

	useEffect(() => {
		const read = readKept();
		startTransition(() => setKept(read));
	}, []);

	useEffect(() => {
		try {
			if (live) localStorage.setItem(ACCOUNT_FIGHTS_KEY, JSON.stringify(live));
			else if (isSignedOut) localStorage.removeItem(ACCOUNT_FIGHTS_KEY);
		} catch {
			// Storage can be full or blocked. The fights are then out of sight without a connection.
		}
	}, [live, isSignedOut]);

	return kept;
}

function readKept(): SavedFight[] | null {
	try {
		const text = localStorage.getItem(ACCOUNT_FIGHTS_KEY);
		return text === null ? null : readSavedFights(text);
	} catch {
		return null;
	}
}

/**
 * Moves the fights in the browser to the account, together with the one that the player wanted to save when they went
 * to sign in. Those that the account has no room for wait in the browser until it has.
 */
function useMoveToAccount(
	account: SavedFight[] | undefined,
	browser: BrowserFights,
) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const { mutate } = useMutation(trpc.fights.saveMany.mutationOptions());
	const waiting = browser.saved.fights;
	const { forget } = browser;
	/** What was sent last, so that the same fights aren't sent again while the account's list catches up. */
	const sent = useRef<string | null>(null);

	useEffect(() => {
		if (!account || !waiting) return;
		const fights = [...waiting, ...readStored(SAVING_KEY)];
		if (fights.length === 0) return;

		const plan = planMove(fights, account, MAX_SAVED_FIGHTS);
		if (plan.forget.length > 0) forget(plan.forget.map(({ id }) => id));
		const attempt = `${plan.send.map(({ id }) => id).join()}|${account.length}`;
		if (plan.send.length === 0 || sent.current === attempt) return;

		sent.current = attempt;
		mutate(
			{ fights: plan.send },
			{
				// Once the list has them, so that fights left over aren't sent before it shows that there's no room.
				onSuccess: (ids) =>
					void queryClient
						.invalidateQueries({ queryKey: trpc.fights.list.queryKey() })
						.finally(() => forget(ids)),
			},
		);
	}, [account, waiting, forget, mutate, queryClient, trpc]);
}

function clearSaveAfterSignIn() {
	try {
		sessionStorage.removeItem(SAVING_KEY);
	} catch {
		// Without storage, nothing was kept.
	}
}

/** The fights in the browser, or the one to save after signing in. Browsers can block storage altogether. */
function readStored(key: typeof SAVED_KEY | typeof SAVING_KEY): SavedFight[] {
	try {
		const storage = key === SAVING_KEY ? sessionStorage : localStorage;
		return readSavedFights(storage.getItem(key));
	} catch {
		return [];
	}
}
