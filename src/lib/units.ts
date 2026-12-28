import { FIGHT_PATH } from "@/battle/share";
import type { Catalogue } from "@/catalogue/types";
import { BATTLE_KEY, FOLDED_KEY } from "@/lib/storage";

declare global {
	interface Window {
		/** What UNITS_SCRIPT asked for, until the app takes it. Null if that failed. */
		earlyUnits?: Promise<Catalogue | null>;
		/** Lets UNITS_SCRIPT ask for the units, if it waits for the result of a remembered fight. */
		startUnits?: () => void;
	}
}

/** The units created by `npm run update-units`. */
const UNITS_URL = "/units.json";

/** How long the units wait for the result of a remembered fight at most, in milliseconds. */
const PATIENCE = 5000;

/** Whether a fight that the app remembers opens on a smaller screen, with the panels folded as they are there at first. */
const OPENS_RESULT = `(()=>{try{const read=key=>JSON.parse(localStorage.getItem(key)),b=read(${JSON.stringify(BATTLE_KEY)}),f=read(${JSON.stringify(FOLDED_KEY)});return document.documentElement.dataset.opening==="remembered"&&!matchMedia("(min-width:64rem)").matches&&b.attacker&&b.defender&&(!f||f.attacker&&f.defender)}catch{}})()`;

/**
 * Loads the units together with the app, on the pages that it's on. It needs them first of all, and would only ask for
 * them once it has loaded itself. A link in the page could do the same, but Safari would load them again for the app.
 *
 * On phones, a remembered fight goes first. It has what its result needs of its units, and what else needs them is in
 * the folded panels. The units, which are a third of all that the app loads, would keep a slow phone from showing it.
 */
export const UNITS_SCRIPT = `if(location.pathname==="/"||location.pathname.startsWith(${JSON.stringify(FIGHT_PATH)})){const load=()=>fetch(${JSON.stringify(UNITS_URL)}).then(r=>r.ok?r.json():null).catch(()=>null);window.earlyUnits=${OPENS_RESULT}?new Promise(r=>{window.startUnits=r;setTimeout(r,${PATIENCE})}).then(load):load()}`;

/** Lets the units load, in case they still wait for the result of a remembered fight. */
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
