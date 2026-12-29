import { useEffect, useState } from "react";
import { copyText } from "@/lib/clipboard";
import { isTouchScreen } from "@/lib/touch";

interface Shared {
	/** What the share sheet calls it. */
	title: string;
	/** What the player shares, as in "this fight", where they have to copy the link themselves. */
	what: string;
	/** The address on this site, which may still have to be made. */
	path: string | Promise<string>;
}

/** Copies links, or opens the share sheet on phones, which reaches the apps players chat in. */
export function useShare() {
	/** Whether a link was copied just now. */
	const [isCopied, setCopied] = useState(false);

	useEffect(() => {
		if (!isCopied) return;
		const timeout = setTimeout(() => setCopied(false), 2000);
		return () => clearTimeout(timeout);
	}, [isCopied]);

	async function share({ title, what, path }: Shared) {
		const link = Promise.resolve(path).then(
			(made) => window.location.origin + made,
		);
		if (navigator.share && isTouchScreen()) {
			const shared = { title, url: await link };
			// Closing the share sheet without sharing counts as an error.
			await navigator.share(shared).catch(() => {});
			return;
		}
		try {
			await copyText(link);
			setCopied(true);
		} catch {
			// Some browsers don't let pages copy, so the player copies the link.
			window.prompt(`Copy the link to ${what}:`, await link);
		}
	}

	return { isCopied, share };
}
