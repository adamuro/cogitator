/** Where a group of a chart is, and how wide its full and its short name are, in pixels. */
export interface CaptionSlot {
	start: number;
	end: number;
	full: number;
	short: number;
}

export interface Caption {
	isShort: boolean;
	/** How far the caption starts before its group, so that it ends where its room does. */
	shift: number;
}

/** How far a caption can reach into the gap after its group, in pixels. */
export const CAPTION_SPILL = 8;
/** The least room between two captions, in pixels. */
export const CAPTION_GAP = 8;

/**
 * A name without the words at its start that it shares with the name before it, such as "Champion" after "Khorne
 * Berzerkers". It keeps its last word.
 */
export function shortenName(name: string, before?: string): string {
	if (!before) return name;
	const words = name.split(" ");
	const others = before.split(" ");
	const shared = words
		.slice(0, -1)
		.findIndex((word, index) => !isSameWord(word, others[index]));
	return words.slice(shared === -1 ? -1 : shared).join(" ");
}

/** The same word, or the same but one has a plural s. */
function isSameWord(word: string, other: string | undefined) {
	const singular = (each: string) => each.toLowerCase().replace(/s$/, "");
	return other !== undefined && singular(word) === singular(other);
}

/**
 * The caption of each group: its full name where that fits from the start of the group to the end of its room, or else
 * its short name. A short name that doesn't fit either starts before its group, as far as the caption before leaves
 * room, and is cut off if it still doesn't fit.
 */
export function placeCaptions(slots: CaptionSlot[]): Caption[] {
	let previousEnd = -CAPTION_GAP;
	return slots.map(({ start, end, full, short }) => {
		const room = end + CAPTION_SPILL;
		if (start + full <= room || start + short <= room) {
			const isShort = start + full > room;
			previousEnd = start + (isShort ? short : full);
			return { isShort, shift: 0 };
		}
		const earliest = previousEnd + CAPTION_GAP;
		const shift = Math.max(0, Math.min(start + short - room, start - earliest));
		previousEnd = room;
		return { isShort: true, shift };
	});
}

/** Whether two lists of captions are the same, so that the chart needn't draw them again. */
export function isSameCaptions(captions: Caption[], others: Caption[]) {
	return (
		captions.length === others.length &&
		captions.every(
			({ isShort, shift }, index) =>
				isShort === others[index]?.isShort && shift === others[index]?.shift,
		)
	);
}
