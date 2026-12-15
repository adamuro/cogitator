import type { UnitKeywords } from "./types";

/** Whether a rule is for a unit, or a model, with these keywords. */
export function isFor(
	{ keywords, excluded }: UnitKeywords,
	unitKeywords: string[],
): boolean {
	const known = new Set(unitKeywords.map(normalize));
	return (
		(!keywords || keywords.some((keyword) => hasKeywords(known, keyword))) &&
		!excluded?.some((keyword) => hasKeywords(known, keyword))
	);
}

/**
 * Whether a unit has all of the keywords in a name such as "ADEPTUS ASTARTES VEHICLE", which rules give as one:
 * "ADEPTUS ASTARTES" and "VEHICLE".
 */
function hasKeywords(known: Set<string>, name: string): boolean {
	const words = normalize(name).split(" ");
	// Whether the words up to each one are made of whole keywords.
	const isSplit = [true];
	for (let end = 1; end <= words.length; end++) {
		isSplit[end] = isSplit.some(
			(isWhole, start) =>
				isWhole && known.has(words.slice(start, end).join(" ")),
		);
	}
	return isSplit[words.length] === true;
}

/**
 * Whether a weapon is one of those that a rule is about, as in "Fidelis/Lance of Illumination". Rules and datasheets can
 * write the same name in another way, such as "storm bolters" for "Storm Bolter".
 * @param profile The one that the weapon attacks with, which a rule can be about, as in "Reaper chain-cleaver - strike".
 */
export function isNamed(names: string, weapon: string, profile = ""): boolean {
	const own = [weapon, `${weapon} - ${profile}`].map(normalizeWeapon);
	return names.split("/").some((name) => own.includes(normalizeWeapon(name)));
}

function normalizeWeapon(name: string): string {
	return normalize(name).replace(/^THE /, "");
}

/** Keywords as rules name them, which can be plural, as in "WAR DOGS" for "WAR DOG" or "HEROES" for "HERO". */
function normalize(keyword: string): string {
	return keyword
		.toUpperCase()
		.replaceAll("’", "'")
		.split(/\s+/)
		.filter(Boolean)
		.map((word) => (word.length > 3 ? word.replace(/(?<=O)ES$|S$/, "") : word))
		.join(" ");
}
