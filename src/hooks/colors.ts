import { useState } from "react";
import { assignColors, type ColorSlots } from "@/battle/colors";

/** Gives each of these a colour that it keeps for as long as it's there, such as the weapons of the attacker. */
export function useColors(ids: string[]): ColorSlots {
	const [slots, setSlots] = useState<ColorSlots>([]);
	const assigned = assignColors(slots, ids);
	if (assigned.some((id, index) => id !== slots[index])) setSlots(assigned);

	return assigned;
}

/**
 * The colours as they were when a result came. It's shown with them while the player changes what attacks, until there's
 * a new one.
 * @param simulated What the result is about.
 */
export function useResultColors(
	colors: ColorSlots,
	simulated: unknown,
): ColorSlots {
	const [kept, setKept] = useState({ colors, simulated });
	if (kept.simulated === simulated) return kept.colors;

	setKept({ colors, simulated });
	return colors;
}
