import type { Battle } from "./types";

/**
 * The fight that the player can go back to, which a link opened another one in place of. Only one is kept, so
 * opening links never loses more than the fight that was put aside before.
 */
export interface Aside {
	/** The fight that isn't shown, if there's one. */
	battle: Battle | null;
	/** Whether that fight is the one that a link opened, rather than the player's own. */
	isShared: boolean;
	/** The fight of the last link as it opened, to tell whether the player has changed it since. */
	opened: string | null;
}

export const NOTHING_ASIDE: Aside = {
	battle: null,
	isShared: false,
	opened: null,
};

/**
 * Puts the fight on show aside for the one that a link opened. An empty fight isn't kept, and neither is the fight of
 * the last link that the player hasn't changed, so that opening links one after another keeps the player's own fight.
 */
export function openLink(shown: Battle, aside: Aside, opened: Battle): Aside {
	const fight = JSON.stringify(shown);
	const link = JSON.stringify(opened);
	const isKept = isEmpty(shown) || fight === aside.opened || fight === link;
	return {
		...(isKept ? aside : { battle: shown, isShared: false }),
		opened: link,
	};
}

/** Shows the fight that was put aside, and puts the one on show aside in its place. */
export function goBack(shown: Battle, aside: Aside): [Battle, Aside] | null {
	if (!aside.battle) return null;
	return [
		aside.battle,
		{
			...aside,
			battle: isEmpty(shown) ? null : shown,
			isShared: !aside.isShared,
		},
	];
}

function isEmpty({ attacker, defender }: Battle): boolean {
	return !attacker && !defender;
}
