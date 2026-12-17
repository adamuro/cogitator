"use client";

import { useEffect } from "react";

/** What the service worker saves its copies in, see public/sw.js. */
const CACHE_PREFIX = "cogitator-";

/**
 * Starts the service worker, which keeps the app working without a connection once it has been opened. Only the built
 * app has it: the files of the development server change without new names.
 */
export function OfflineSupport() {
	useEffect(() => {
		if (!("serviceWorker" in navigator)) return;
		if (process.env.NODE_ENV !== "production") {
			// One that a build at the same address started would serve its old files to the development server.
			void stopServiceWorker();
			return;
		}

		// Once the page has loaded, since the worker loads everything again to save it.
		const start = () =>
			void navigator.serviceWorker
				.register("/sw.js", { updateViaCache: "none" })
				.catch(() => {
					// Without it, the app needs a connection, as it did before.
				});
		if (document.readyState === "complete") start();
		else window.addEventListener("load", start, { once: true });
		return () => window.removeEventListener("load", start);
	}, []);

	return null;
}

async function stopServiceWorker() {
	const registrations = await navigator.serviceWorker.getRegistrations();
	await Promise.all(
		registrations.map((registration) => registration.unregister()),
	);
	const names = await caches.keys();
	await Promise.all(
		names
			.filter((name) => name.startsWith(CACHE_PREFIX))
			.map((name) => caches.delete(name)),
	);
}
