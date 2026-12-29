import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Catalogue } from "@/catalogue/types";

/** The tests in a browser have units of their own. */
const UNITS_FILE =
	process.env.UNITS_FILE ??
	join(/* turbopackIgnore: true */ process.cwd(), "public", "units.json");

let catalogue: Promise<Catalogue> | undefined;

/** The catalogue that `npm run update-units` saved, which the server reads once to open links. */
export function loadCatalogue(): Promise<Catalogue> {
	if (catalogue) return catalogue;

	catalogue = readFile(UNITS_FILE, "utf8").then((text) => JSON.parse(text));
	catalogue.catch((error) => {
		console.error("Links can't be opened without the unit data.", error);
		// The next link tries again.
		catalogue = undefined;
	});
	return catalogue;
}
