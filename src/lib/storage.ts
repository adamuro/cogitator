/** All values that the app remembers start with this. */
export const STORAGE_PREFIX = "cogitator-";

/** The fight that the app shows again when it's opened. */
export const BATTLE_KEY = `${STORAGE_PREFIX}battle`;

/** Whether the player has folded away the panel of each side. */
export const FOLDED_KEY = `${STORAGE_PREFIX}folded`;

/** The theme that the player switched to, while it isn't the one that their device is set to. */
export const THEME_KEY = `${STORAGE_PREFIX}theme`;

/** Where earlier versions remembered the fight that the player could go back to, which is now forgotten on reload. */
export const OLD_ASIDE_KEY = `${STORAGE_PREFIX}aside`;

/** The units that the player used last on each side, which come first when they choose one. */
export const RECENT_KEY = `${STORAGE_PREFIX}recent`;

/** The fights, attackers and defenders that the player saved in the browser, before they signed in. */
export const SAVED_KEY = `${STORAGE_PREFIX}saved`;

/** The ids of the saved fight, attacker and defender that were last on show, which the player can save changes to. */
export const LAST_SAVED_KEYS = {
	fight: `${STORAGE_PREFIX}last-saved`,
	attacker: `${STORAGE_PREFIX}last-saved-attacker`,
	defender: `${STORAGE_PREFIX}last-saved-defender`,
};

/**
 * The army lists that the player imported in the browser: all of them until they sign in, and then those on their way
 * to their account.
 */
export const LISTS_KEY = `${STORAGE_PREFIX}lists`;

/** The army list of a link that the player opened, which the browser only keeps until they close the tab. */
export const SHARED_LIST_KEY = `${STORAGE_PREFIX}shared-list`;

/** The fight that the player wanted to save when they went to sign in, which their account saves once they're back. */
export const SAVING_KEY = `${STORAGE_PREFIX}saving`;

/** The player who was signed in last, who's shown while the account can't be reached. */
export const ACCOUNT_KEY = `${STORAGE_PREFIX}account`;

/** The fights that the account had when it was last reached, which are shown while it can't be. */
export const ACCOUNT_FIGHTS_KEY = `${STORAGE_PREFIX}account-fights`;

/** The army lists that the account had when it was last reached, which are shown while it can't be. */
export const ACCOUNT_LISTS_KEY = `${STORAGE_PREFIX}account-lists`;
