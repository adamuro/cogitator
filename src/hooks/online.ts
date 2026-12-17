"use client";

import { useSyncExternalStore } from "react";

/** Whether the device has a connection, as far as the browser knows. The page made on the server takes it that it has. */
export function useOnline(): boolean {
	return useSyncExternalStore(subscribe, isOnline, () => true);
}

function subscribe(onChange: () => void) {
	window.addEventListener("online", onChange);
	window.addEventListener("offline", onChange);
	return () => {
		window.removeEventListener("online", onChange);
		window.removeEventListener("offline", onChange);
	};
}

function isOnline() {
	return navigator.onLine;
}
