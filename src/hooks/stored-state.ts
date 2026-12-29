import { startTransition, useEffect, useState } from "react";
import {
	ACCOUNT_FIGHTS_KEY,
	ACCOUNT_KEY,
	ACCOUNT_LISTS_KEY,
	LISTS_KEY,
	SAVED_KEY,
	SHARED_LIST_KEY,
	STORAGE_PREFIX,
} from "@/lib/storage";

/**
 * Works like useState, but remembers the value after the page is closed. It's null until the remembered
 * value has been read. Until there's one, the value is the initial one, or what a function returns, for
 * example to suit the screen.
 */
export function useStoredState<T>(key: string, initial: T | (() => T)) {
	const [state, setState] = useState<T | null>(null);

	useEffect(() => {
		const stored = read(key) as T | null;
		const value = stored ?? (isFunction(initial) ? initial() : initial);
		// Much of the page can change with it. React does that in small steps, so that phones still answer to touches.
		startTransition(() => setState(value));
	}, [key, initial]);

	function setStoredState(value: T) {
		setState(value);
		try {
			localStorage.setItem(key, JSON.stringify(value));
		} catch {
			// Storage can be full or blocked. The value then lasts until the page is closed.
		}
	}

	return [state, setStoredState] as const;
}

/** What's kept when the app forgets everything else. */
const KEPT_KEYS = new Set([
	SAVED_KEY,
	ACCOUNT_KEY,
	ACCOUNT_FIGHTS_KEY,
	LISTS_KEY,
	ACCOUNT_LISTS_KEY,
]);

/**
 * Forgets everything, for example after an old remembered fight crashed the app. The fights that the player saved are
 * kept, in the browser or as their account had them, since they're only opened when the player chooses one, and the
 * app checks them when it reads them. So is the player who was signed in, who goes with the account's fights, and so
 * are the lists that the player imported, in the browser or as their account had them, which the app checks too. The
 * list of a link can be opened again.
 */
export function clearStoredState() {
	for (const key of Object.keys(localStorage)) {
		if (key.startsWith(STORAGE_PREFIX) && !KEPT_KEYS.has(key)) {
			localStorage.removeItem(key);
		}
	}
	sessionStorage.removeItem(SHARED_LIST_KEY);
}

/** Forgets one value, such as one that the app no longer remembers. */
export function forgetStoredState(key: string) {
	try {
		localStorage.removeItem(key);
	} catch {
		// Storage can be blocked, and then there's nothing to forget.
	}
}

function read(key: string): unknown {
	try {
		const stored = localStorage.getItem(key);
		return stored ? JSON.parse(stored) : null;
	} catch {
		return null;
	}
}

function isFunction<T>(initial: T | (() => T)): initial is () => T {
	return typeof initial === "function";
}
