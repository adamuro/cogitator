import type { Catalogue } from "@/catalogue/types";
import { readPasted, toStoredList } from "@/lists/import";
import { matchList } from "@/lists/match";
import { getListPath, shareList } from "@/lists/share";
import { CATALOGUE } from "./catalogue";

/**
 * Army lists, as the Warhammer 40,000 app exports them. This one has two Hellblaster Squads that are the same, and says
 * which unit its captain is attached to.
 */
export const NIGHT_WATCH = `Night Watch (575 points)

Space Marines
Gladius Task Force
Strike Force (2,000 points)

Attached Units
Attached Unit 1

Captain (80 points)
• Attached as: Leader (Character)
  • Warlord
  • 1x Master-crafted bolter
    1x Master-crafted power weapon

Intercessor Squad (80 points)
• Attached as: Bodyguard
  • 5x Intercessor
    • 5x Bolt rifle
      5x Close combat weapon

OTHER DATASHEETS

Hellblaster Squad (110 points)
  • 5x Hellblaster
    • 5x Plasma incinerator
      5x Close combat weapon

Hellblaster Squad (110 points)
  • 5x Hellblaster
    • 5x Plasma incinerator
      5x Close combat weapon

Redemptor Dreadnought (195 points)
  • 1x Macro plasma incinerator
  • 1x Onslaught gatling cannon
  • 1x Redemptor fist

Exported with App Version: v2.0.5 (128), Data Version: v1000`;

/** This one has Boyz of two sizes, and doesn't say which unit its Warboss is attached to. */
export const GREEN_TIDE = `Green Tide (530 points)

Orks
War Horde
Strike Force (2,000 points)

CHARACTERS

Warboss (65 points)
  • 1x Power klaw

BATTLELINE

Boyz (80 points)
  • 10x Boy
    • 10x Choppa
      10x Slugga

Boyz (160 points)
  • 20x Boy
    • 20x Choppa
      20x Slugga

OTHER DATASHEETS

Nobz (105 points)
  • 5x Nob
    • 5x Big choppa
      5x Kombi-weapon

Deff Dread (120 points)
  • 1x Big shoota
  • 1x Dread klaw

Exported with App Version: v2.0.5 (128), Data Version: v1000`;

/**
 * The address that the app shares a list with, as other apps export it, for someone else who imported it.
 * @param catalogue The units that it's for, if those aren't the ones of the tests.
 */
export async function getListLink(
	text: string,
	catalogue: Catalogue = CATALOGUE,
): Promise<string> {
	const { name, list } = toStoredList(await readPasted(text), catalogue);
	// The same one each time, so that it's the same link.
	const own = { id: name.replace(/\W/g, ""), name };
	return getListPath(shareList(own, matchList(list, catalogue), catalogue));
}
