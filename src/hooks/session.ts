"use client";

import { startTransition, useDeferredValue, useEffect, useState } from "react";
import { authClient } from "@/lib/auth-client";
import { ACCOUNT_KEY } from "@/lib/storage";

/** The player who's signed in, as the app shows them. */
export interface Player {
	name: string;
	email: string;
	image?: string | null;
}

interface Session {
	/** Null if nobody is signed in. */
	session: { user: Player } | null;
	/** Set until the app knows whether someone is signed in. */
	isPending: boolean;
	/** Set while the account can't be reached, so that the player is the one who was signed in last. */
	isRemembered: boolean;
}

/**
 * Who's signed in. While the account can't be reached, such as without a connection, it's the player who was signed in
 * last, so that their saved fights are still on show. Only their name, email address and picture are remembered, never
 * the session.
 */
export function useSession(): Session {
	// Much of the page changes once it's known. Deferred, React does that in small steps, so that phones still answer to
	// touches.
	const { data, error, isPending } = useDeferredValue(authClient.useSession());
	// The account refuses players who aren't signed in. Anything else means that it couldn't answer.
	const isUnreachable = error !== null && error.status !== 401;
	const user = data?.user;
	/** The player who was signed in last, once read since the account stopped answering. */
	const [remembered, setRemembered] = useState<Player | null>();

	useEffect(() => {
		if (isPending) return;
		// Read again the next time that the account can't be reached, since another tab may have signed in or out.
		const last = isUnreachable ? readPlayer() : undefined;
		startTransition(() => setRemembered(last));
		if (isUnreachable) return;
		if (user) {
			const { name, email, image } = user;
			writePlayer({ name, email, image: image ?? null });
		} else {
			forgetPlayer();
		}
	}, [isPending, isUnreachable, user]);

	const shown = user ?? (isUnreachable ? remembered : null);
	return {
		session: shown ? { user: shown } : null,
		isPending:
			isPending || (!user && isUnreachable && remembered === undefined),
		isRemembered: !user && Boolean(shown),
	};
}

function readPlayer(): Player | null {
	try {
		const stored: unknown = JSON.parse(
			localStorage.getItem(ACCOUNT_KEY) ?? "null",
		);
		if (typeof stored !== "object" || stored === null) return null;
		const { name, email, image } = stored as Record<string, unknown>;
		return typeof name === "string" && typeof email === "string"
			? { name, email, image: typeof image === "string" ? image : null }
			: null;
	} catch {
		return null;
	}
}

function writePlayer(player: Player) {
	try {
		localStorage.setItem(ACCOUNT_KEY, JSON.stringify(player));
	} catch {
		// Storage can be full or blocked. The player is then signed out without a connection.
	}
}

function forgetPlayer() {
	try {
		localStorage.removeItem(ACCOUNT_KEY);
	} catch {
		// Storage can be blocked, and then there's nothing to forget.
	}
}
