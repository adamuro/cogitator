import "server-only";

import { cache } from "react";
import { type OpenedFight, playOut } from "@/battle/played";
import { fitBattle } from "@/battle/refresh";
import { openFight } from "@/battle/share";
import type { Detachment, Stratagem, Unit } from "@/catalogue/types";
import { loadCatalogue } from "./catalogue";

/** The app's links are much shorter, even with custom units, so longer ones aren't worth unpacking. */
const MAX_CODE_LENGTH = 4000;

/**
 * The most characters that a fight can have to be sent with its page, a few times more than one between the biggest
 * units. A link can hold the same letters over and over, which unpack to far more.
 */
const MAX_FIGHT_LENGTH = 300_000;

interface Rules {
	datasheets: ReadonlyMap<string, Unit>;
	stratagems: ReadonlyMap<string, Stratagem>;
	detachments: ReadonlyMap<string, Detachment>;
}

let rules: Promise<Rules> | undefined;

/** The catalogue by the ids that links have, which is put together once. */
async function loadRules(): Promise<Rules> {
	rules ??= loadCatalogue().then((catalogue) => ({
		datasheets: new Map(catalogue.units.map((unit) => [unit.id, unit])),
		stratagems: new Map(
			catalogue.stratagems.map((stratagem) => [stratagem.id, stratagem]),
		),
		detachments: new Map(
			catalogue.detachments.map((detachment) => [detachment.id, detachment]),
		),
	}));
	try {
		return await rules;
	} catch (error) {
		// The next link tries again.
		rules = undefined;
		throw error;
	}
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
