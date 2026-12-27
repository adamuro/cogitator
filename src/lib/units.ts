import { FIGHT_PATH } from "@/battle/share";
import type { Catalogue } from "@/catalogue/types";

declare global {
	interface Window {
		/** What UNITS_SCRIPT asked for, until the app takes it. Null if that failed. */
		earlyUnits?: Promise<Catalogue | null>;
	}
}

/** The units created by `npm run update-units`. */
const UNITS_URL = "/units.json";

/**
 * Loads the units together with the app, on the pages that it's on. It needs them first of all, and would only ask for
 * them once it has loaded itself. A link in the page could do the same, but Safari would load them again for the app.
 */
export const UNITS_SCRIPT = `if(location.pathname==="/"||location.pathname.startsWith(${JSON.stringify(FIGHT_PATH)}))window.earlyUnits=fetch(${JSON.stringify(UNITS_URL)}).then(r=>r.ok?r.json():null).catch(()=>null);`;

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
