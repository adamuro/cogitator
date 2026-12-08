"use client";

import {
	type SavedFight,
	addSavedFight,
	planMove,
	readSavedFights,
	renameSavedFight,
	toName,
} from "@/battle/saved";
import type { SharedFight } from "@/battle/share";
import { authClient } from "@/lib/auth-client";
import { MAX_BROWSER_FIGHTS, MAX_SAVED_FIGHTS } from "@/lib/saved-fights";
import { SAVED_KEY, SAVING_KEY } from "@/lib/storage";
import { api } from "@/trpc/react";
import {
	type ReactNode,
	createContext,
	useCallback,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react";

/** How saving a fight went: "full" when there's no room for another one. */
export type SaveResult = "saved" | "full" | "failed";

interface SavedFights {
	/** Where the fights are kept, or null until it's known whether the player is signed in. */
	place: "browser" | "account" | null;
	/** How many fights fit there. */
	max: number;
	/** The fights, newest first. Undefined until they've loaded. */
	fights: SavedFight[] | undefined;
	/** Whether the fights couldn't be loaded. */
	isFailed: boolean;
	save: (name: string, fight: SharedFight) => Promise<SaveResult>;
	/** Gives a fight another name. A name with nothing in it changes nothing. */
	rename: (id: string, name: string) => void;
	remove: (id: string) => void;
}

const LOADING: SavedFights = {
	place: null,
	max: MAX_BROWSER_FIGHTS,
	fights: undefined,
	isFailed: false,
	save: async () => "failed",
	rename: () => {},
	remove: () => {},
};

const SavedFightsContext = createContext<SavedFights>(LOADING);

/** The fights that the player saved: in their account once they've signed in, and in the browser until then. */
export function useSavedFights(): SavedFights {
	return useContext(SavedFightsContext);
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
		const read = () => setFights(readStored(SAVED_KEY));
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
		async (name: string, fight: SharedFight): Promise<SaveResult> => {
			let isFull = false;
			const isWritten = change((stored) => {
				isFull = stored.length >= MAX_BROWSER_FIGHTS;
				return isFull ? null : addSavedFight(stored, name, fight);
			});
			return isFull ? "full" : isWritten ? "saved" : "failed";
		},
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
			save,
			rename,
			remove,
		},
		forget,
	};
}

/** The player's account keeps their fights once they've signed in, and takes over the ones in the browser. */
function AccountFights({
	browser,
	children,
}: {
	browser: BrowserFights;
	children: ReactNode;
}) {
	const { data: session, isPending } = authClient.useSession();
	const isSignedIn = Boolean(session);
	const utils = api.useUtils();
	const list = api.fights.list.useQuery(undefined, { enabled: isSignedIn });

	const saving = api.fights.save.useMutation({
		onSuccess: (created) => {
			const old = utils.fights.list.getData();
			if (old) utils.fights.list.setData(undefined, [created, ...old]);
			else void utils.fights.list.invalidate();
		},
	});
	// A fight has its new name in the list at once, and gets the old one back if that didn't work.
	const renaming = api.fights.rename.useMutation({
		onMutate: async ({ id, name }) => {
			await utils.fights.list.cancel();
			const old = utils.fights.list.getData();
			utils.fights.list.setData(
				undefined,
				(fights) => fights && renameSavedFight(fights, id, name),
			);
			return { old };
		},
		onError: (_error, _input, context) =>
			utils.fights.list.setData(undefined, context?.old),
	});
	// A fight is gone from the list as soon as the player deletes it, and comes back if that didn't work.
	const removing = api.fights.remove.useMutation({
		onMutate: async ({ id }) => {
			await utils.fights.list.cancel();
			const old = utils.fights.list.getData();
			utils.fights.list.setData(undefined, (fights) =>
				fights?.filter((fight) => fight.id !== id),
			);
			return { old };
		},
		onError: (_error, _input, context) =>
			utils.fights.list.setData(undefined, context?.old),
	});

	useMoveToAccount(isSignedIn ? list.data : undefined, browser);

	// The fight that the player wanted to save waits only while they sign in, and they're back without signing in.
	useEffect(() => {
		if (!isPending && !session) clearSaveAfterSignIn();
	}, [isPending, session]);

	async function save(name: string, fight: SharedFight): Promise<SaveResult> {
		try {
			await saving.mutateAsync({ name, fight });
			return "saved";
		} catch (error) {
			const isFull =
				error instanceof Error &&
				"data" in error &&
				(error.data as { code?: string } | undefined)?.code === "FORBIDDEN";
			// The player may have saved fights on another device since the list loaded.
			if (isFull) void utils.fights.list.invalidate();
			return isFull ? "full" : "failed";
		}
	}

	const saved: SavedFights = isPending
		? LOADING
		: session
			? {
					place: "account",
					max: MAX_SAVED_FIGHTS,
					fights: list.data,
					isFailed: list.isError,
					save,
					rename: (id, name) => {
						const renamed = toName(name);
						if (renamed) renaming.mutate({ id, name: renamed });
					},
					remove: (id) => removing.mutate({ id }),
				}
			: browser.saved;
	return (
		<SavedFightsContext.Provider value={saved}>
			{children}
		</SavedFightsContext.Provider>
	);
}

/**
 * Moves the fights in the browser to the account, together with the one that the player wanted to save when they went
 * to sign in. Those that the account has no room for wait in the browser until it has.
 */
function useMoveToAccount(
	account: SavedFight[] | undefined,
	browser: BrowserFights,
) {
	const utils = api.useUtils();
	const moving = api.fights.saveMany.useMutation();
	const { mutate } = moving;
	const waiting = browser.saved.fights;
	const { forget } = browser;
	/** What was sent last, so that the same fights aren't sent again while the account's list catches up. */
	const sent = useRef<string | null>(null);

	useEffect(() => {
		if (!account || !waiting) return;
		const fights = [...waiting, ...readStored(SAVING_KEY)];
		if (fights.length === 0) return;

		const plan = planMove(fights, account, MAX_SAVED_FIGHTS - account.length);
		if (plan.forget.length > 0) forget(plan.forget.map(({ id }) => id));
		const attempt = `${plan.send.map(({ id }) => id).join()}|${account.length}`;
		if (plan.send.length === 0 || sent.current === attempt) return;

		sent.current = attempt;
		mutate(
			{ fights: plan.send },
			{
				// Once the list has them, so that fights left over aren't sent before it shows that there's no room.
				onSuccess: (ids) =>
					void utils.fights.list.invalidate().finally(() => forget(ids)),
			},
		);
	}, [account, waiting, forget, mutate, utils]);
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
