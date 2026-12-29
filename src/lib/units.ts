import { FIGHT_PATH } from "@/battle/share";
import type { Catalogue } from "@/catalogue/types";
import { IS_LINK } from "@/lib/links";
import { BATTLE_KEY, FOLDED_KEY } from "@/lib/storage";

declare global {
	interface Window {
		/** What UNITS_SCRIPT asked for, until the app takes it. Null if that failed. */
		earlyUnits?: Promise<Catalogue | null>;
		/** Lets UNITS_SCRIPT ask for the units, if it waits for the result of the fight that the page opens with. */
		startUnits?: () => void;
	}
}

/** The units created by `npm run update-units`. */
const UNITS_URL = "/units.json";

/** How long the units wait for the result of a fight at most, in milliseconds. */
const PATIENCE = 5000;

/**
 * Whether the page opens with the result of a fight on a smaller screen, which has the panels folded then: the fight of
 * a link, or the one that the app remembers, unless the player has left a panel unfolded.
 */
const OPENS_RESULT = `(()=>{try{if(matchMedia("(min-width:64rem)").matches)return false;if(location.pathname.startsWith(${JSON.stringify(FIGHT_PATH)}))return true;const read=key=>JSON.parse(localStorage.getItem(key)),b=read(${JSON.stringify(BATTLE_KEY)}),f=read(${JSON.stringify(FOLDED_KEY)});return document.documentElement.dataset.opening==="remembered"&&b.attacker&&b.defender&&(!f||f.attacker&&f.defender)}catch{}})()`;

/**
 * Loads the units together with the app, on the pages that it's on. It needs them first of all, and would only ask for
 * them once it has loaded itself. A link in the page could do the same, but Safari would load them again for the app.
 *
 * On phones, a fight that's there without them goes first: a remembered one, or that of a link, which the server sends
 * with the page. It has what its result needs of its units, and what else needs them is in the folded panels. The units,
 * which are a third of all that the app loads, would keep a slow phone from starting the app.
 */
export const UNITS_SCRIPT = `if(location.pathname==="/"||${IS_LINK}){const load=()=>fetch(${JSON.stringify(UNITS_URL)}).then(r=>r.ok?r.json():null).catch(()=>null);window.earlyUnits=${OPENS_RESULT}?new Promise(r=>{window.startUnits=r;setTimeout(r,${PATIENCE})}).then(load):load()}`;

/** Lets the units load, in case they still wait for the result of a fight. */
export function startUnits() {
	window.startUnits?.();
}

/** Takes the units that the page has asked for already. Without any, it asks for them itself. */
export async function loadUnits(): Promise<Catalogue> {
	const early = window.earlyUnits;
	window.earlyUnits = undefined;
	const units = await early;
	if (units) return units;

	const response = await fetch(UNITS_URL);
	if (!response.ok) throw new Error("The unit data is missing.");
	return response.json();
}
