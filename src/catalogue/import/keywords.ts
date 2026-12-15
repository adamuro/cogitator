import type { UnitKeywords } from "../types";

/** A word of a keyword, which starts with a capital letter or a number, as in "Adeptus", "ADEPTUS" or "1st". */
const WORD = "(?:\\p{Lu}|\\d+\\p{L})[\\p{L}\\p{N}'’%-]*";
/** A keyword, such as "Adeptus Astartes Vehicle", "Avatar of Khaine" or "Blades for Hire". */
export const NAME = `${WORD}(?: (?:of the|of|the|for|OF THE|OF|THE|FOR) ${WORD}| ${WORD})*`;
/** One or more keywords, as in "Wraithblades, Wraithguard or Wraithlord". */
export const LIST = `${NAME}(?:(?:,? or |,? and |, | ?/ ?)${NAME})*`;
export const NAMES = `(?<names>${LIST})`;
export const EXCLUDING = "(?: ?\\(excluding (?<excluded>[^)]*)\\))?";
export const NOUN = "(?<noun>units?|models?)(['’]s?)?";

export function isModels(noun: string): boolean {
	return /^models?$/i.test(noun);
}

/** Reads keywords such as "Adeptus Custodes Infantry or Mounted", and those that are excluded. */
export function readKeywords(
	names = "",
	excluded = "",
	models = false,
): UnitKeywords {
	const keywords = splitKeywords(names);
	const without = splitKeywords(
		excluded.replace(/\b(?:units?|models?)\b/gi, ""),
	);
	return {
		...(keywords.length > 0 && { keywords }),
		...(without.length > 0 && { excluded: without }),
		...(models && keywords.length + without.length > 0 && { models }),
	};
}

export function splitKeywords(text: string): string[] {
	return text
		.split(/,? or |,? and |, | ?\/ ?/)
		.map((name) =>
			name
				.replace(/^\d+(?=\p{L})|%/gu, "")
				.trim()
				.toUpperCase(),
		)
		.filter(Boolean);
}
