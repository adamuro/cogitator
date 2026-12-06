import { useEffect, useState } from "react";

/**
 * Works like useState, but remembers the value after the page is closed. It's null until the remembered
 * value has been read.
 */
export function useStoredState<T>(key: string, initial: T) {
	const [state, setState] = useState<T | null>(null);

	useEffect(() => {
		setState((read(key) as T | null) ?? initial);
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

/** All remembered values start with this. */
export const STORAGE_PREFIX = "cogitator-";

/** Forgets everything, for example after an old remembered fight crashed the app. */
export function clearStoredState() {
	for (const key of Object.keys(localStorage)) {
		if (key.startsWith(STORAGE_PREFIX)) localStorage.removeItem(key);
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
