import { getAttackerKeys, getAttackerNames } from "@/battle/attackers";
import { type ColorSlots, getColor } from "@/battle/colors";
import type { Battle } from "@/battle/types";
import type { Part } from "./parts";

/**
 * How the charts tell several attackers apart, in their order.
 * @param colors By the keys of the attackers.
 */
export function getAttackerParts(
	attacks: Battle[],
	colors: ColorSlots,
): Part[] {
	const names = getAttackerNames(attacks);
	return getAttackerKeys(attacks).map((id, place) => ({
		id,
		name: names[place] ?? "",
		color: getColor(colors, id),
	}));
}
