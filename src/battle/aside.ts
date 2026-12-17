import type { Battle } from "./types";

/**
 * The fight that the player can go back to, which a link opened another one in place of. It lasts until the page is
 * reloaded, so a link, which opens the app anew, starts without one.
 */
export interface Aside {
	/** The fight that isn't shown, if there's one. */
	battle: Battle | null;
	/** Whether that fight is the one that a link opened, rather than the player's own. */
	isShared: boolean;
}

export const NOTHING_ASIDE: Aside = { battle: null, isShared: false };

/** Puts the fight on show aside for the one that a link opened, unless it's empty or the same fight. */
export function openLink(shown: Battle, opened: Battle): Aside {
	const isKept =
		!isEmpty(shown) && JSON.stringify(shown) !== JSON.stringify(opened);
	return isKept ? { battle: shown, isShared: false } : NOTHING_ASIDE;
}

/**
 * Shows a saved fight in place of the player's own, without a way back: only links put fights aside. If the player has
 * gone back to their fight from a link, the shared one stays aside. If the shared fight is on show, it goes aside in
 * place of the player's own fight, which the saved one replaces.
 */
export function openSaved(shown: Battle, aside: Aside): Aside {
	const isSharedShown = aside.battle !== null && !aside.isShared;
	return isSharedShown
		? { battle: isEmpty(shown) ? null : shown, isShared: true }
		: aside;
}

/** Shows the fight that was put aside, and puts the one on show aside in its place. */
export function goBack(shown: Battle, aside: Aside): [Battle, Aside] | null {
	if (!aside.battle) return null;
	return [
		aside.battle,
		{ battle: isEmpty(shown) ? null : shown, isShared: !aside.isShared },
	];
}

/** Whether the fight has neither an attacker nor a defender yet. */
export function isEmpty({ attacker, defender }: Battle): boolean {
	return !attacker && !defender;
}
