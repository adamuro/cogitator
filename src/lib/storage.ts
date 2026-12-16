/** All values that the app remembers start with this. */
export const STORAGE_PREFIX = "cogitator-";

/** The fight that the app shows again when it's opened. */
export const BATTLE_KEY = `${STORAGE_PREFIX}battle`;

/** Where earlier versions remembered the fight that the player could go back to, which is now forgotten on reload. */
export const OLD_ASIDE_KEY = `${STORAGE_PREFIX}aside`;

/** The fights, attackers and defenders that the player saved in the browser, before they signed in. */
export const SAVED_KEY = `${STORAGE_PREFIX}saved`;

/** The ids of the saved fight, attacker and defender that were last on show, which the player can save changes to. */
export const LAST_SAVED_KEYS = {
	fight: `${STORAGE_PREFIX}last-saved`,
	attacker: `${STORAGE_PREFIX}last-saved-attacker`,
	defender: `${STORAGE_PREFIX}last-saved-defender`,
};

/** The fight that the player wanted to save when they went to sign in, which their account saves once they're back. */
export const SAVING_KEY = `${STORAGE_PREFIX}saving`;
