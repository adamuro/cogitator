import { useEffect, useState } from "react";
import { SAVED_KEY, STORAGE_PREFIX } from "@/lib/storage";

/**
 * Works like useState, but remembers the value after the page is closed. It's null until the remembered
 * value has been read. Until there's one, the value is the initial one, or what a function returns, for
 * example to suit the screen.
 */
export function useStoredState<T>(key: string, initial: T | (() => T)) {
	const [state, setState] = useState<T | null>(null);

	useEffect(() => {
		const stored = read(key) as T | null;
		setState(stored ?? (isFunction(initial) ? initial() : initial));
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

/**
 * Forgets everything, for example after an old remembered fight crashed the app. The fights that the player saved are
 * kept: they're only opened when the player chooses one, and the app checks them when it reads them.
 */
export function clearStoredState() {
	for (const key of Object.keys(localStorage)) {
		if (key.startsWith(STORAGE_PREFIX) && key !== SAVED_KEY) {
			localStorage.removeItem(key);
		}
	}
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
