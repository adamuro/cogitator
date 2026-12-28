import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { cache } from "react";
import { type OpenedFight, playOut } from "@/battle/played";
import { fitBattle } from "@/battle/refresh";
import { openFight } from "@/battle/share";
import type { Catalogue, Detachment, Stratagem, Unit } from "@/catalogue/types";

/** The app's links are much shorter, even with custom units, so longer ones aren't worth unpacking. */
const MAX_CODE_LENGTH = 4000;

/**
 * The most characters that a fight can have to be sent with its page, a few times more than one between the biggest
 * units. A link can hold the same letters over and over, which unpack to far more.
 */
const MAX_FIGHT_LENGTH = 300_000;

/** The tests in a browser have units of their own. */
const UNITS_FILE =
	process.env.UNITS_FILE ??
	join(/* turbopackIgnore: true */ process.cwd(), "public", "units.json");

interface Rules {
	datasheets: ReadonlyMap<string, Unit>;
	stratagems: ReadonlyMap<string, Stratagem>;
	detachments: ReadonlyMap<string, Detachment>;
}

let rules: Promise<Rules> | undefined;

/** The catalogue that `npm run update-units` saved, which the server reads once. */
function loadRules(): Promise<Rules> {
	if (rules) return rules;

	rules = readFile(UNITS_FILE, "utf8").then((text) => {
		const catalogue: Catalogue = JSON.parse(text);
		return {
			datasheets: new Map(catalogue.units.map((unit) => [unit.id, unit])),
			stratagems: new Map(
				catalogue.stratagems.map((stratagem) => [stratagem.id, stratagem]),
			),
			detachments: new Map(
				catalogue.detachments.map((detachment) => [detachment.id, detachment]),
			),
		};
	});
	rules.catch((error) => {
		console.error("Links can't be opened without the unit data.", error);
		// The next link tries again.
		rules = undefined;
	});
	return rules;
}

/**
 * Opens the fight of a link and plays it out, the way the app does. The page and its title share the answer. Returns
 * null if the link is broken, which the app then says, or if it's too long.
 */
export const openSharedFight = cache(
	async (code: string): Promise<OpenedFight | null> => {
		if (code.length > MAX_CODE_LENGTH) return null;

		try {
			const { datasheets, stratagems, detachments } = await loadRules();
			const battle = fitBattle(
				await openFight(code, datasheets, stratagems, detachments),
				datasheets,
				stratagems,
				detachments,
			);
			if (JSON.stringify(battle).length > MAX_FIGHT_LENGTH) return null;
			return { battle, played: playOut(battle) };
		} catch {
			return null;
		}
	},
);
