import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { type FightPreview, previewFight } from "@/battle/preview";
import { fitBattle } from "@/battle/refresh";
import { openFight } from "@/battle/share";
import type { Catalogue, Stratagem, Unit } from "@/catalogue/types";

/** The app's links are much shorter, even with custom units, so longer ones aren't worth unpacking. */
const MAX_CODE_LENGTH = 4000;

interface Rules {
	datasheets: ReadonlyMap<string, Unit>;
	stratagems: ReadonlyMap<string, Stratagem>;
}

let rules: Promise<Rules> | undefined;

/** The catalogue that `npm run update-units` saved, which the server reads once. */
function loadRules(): Promise<Rules> {
	if (rules) return rules;

	rules = readFile(join(process.cwd(), "public", "units.json"), "utf8").then(
		(text) => {
			const catalogue: Catalogue = JSON.parse(text);
			return {
				datasheets: new Map(catalogue.units.map((unit) => [unit.id, unit])),
				stratagems: new Map(
					catalogue.stratagems.map((stratagem) => [stratagem.id, stratagem]),
				),
			};
		},
	);
	rules.catch((error) => {
		console.error("Fights can't be previewed without the unit data.", error);
		// The next preview tries again.
		rules = undefined;
	});
	return rules;
}

/**
 * Plays out the fight of a link, the way the app does once the link is opened. Returns null if the link
 * is broken or its fight can't be previewed, which then gets the app's own preview.
 */
export async function getFightPreview(
	code: string,
): Promise<FightPreview | null> {
	if (code.length > MAX_CODE_LENGTH) return null;

	try {
		const { datasheets, stratagems } = await loadRules();
		const battle = await openFight(code, datasheets, stratagems);
		return previewFight(fitBattle(battle, datasheets, stratagems));
	} catch {
		return null;
	}
}
