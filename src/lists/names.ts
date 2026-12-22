/**
 * Words that list builders and datasheets add to some names and not to others, as in "Prosecutor Squad" or "The Blade
 * of Destruction".
 */
const FILLER = new Set(["squad", "team", "the"]);

/** The words of a name in lower case, without accents or punctuation, so that "Shas’ui" is the same as "Shas'ui". */
export function toWords(name: string): string[] {
	return (
		name
			.normalize("NFKD")
			.replace(/\p{Mark}/gu, "")
			.toLowerCase()
			.replace(/['’‘`´]/g, "")
			.match(/[a-z0-9]+/g) ?? []
	);
}

/** A name as a key that the same name in another case or with other punctuation has too, such as "Bolt Pistol". */
export function toKey(name: string): string {
	return toWords(name).join(" ");
}

/**
 * The words of a name in the singular and without filler words, so that names which only differ in those are the same,
 * such as "Prosecutors" and "Prosecutor Squad".
 */
export function toLooseWords(name: string): string[] {
	return toWords(name)
		.filter((word) => !FILLER.has(word))
		.map(toSingular);
}

/** A name as a key that names which only differ in plurals or filler words have too. */
export function toLooseKey(name: string): string {
	return toLooseWords(name).join(" ");
}

/** The same on both sides is all that matters, so a simple rule is enough. */
function toSingular(word: string): string {
	return word.length > 3 && word.endsWith("s") && !word.endsWith("ss")
		? word.slice(0, -1)
		: word;
}

/**
 * The name of a weapon without what list builders add to the names of its profiles, as in "➤ Plasma pistol - standard"
 * or "Guardian spear (melee)".
 */
export function toBaseName(name: string): string {
	return name
		.replace(/^[\s➤>]+/u, "")
		.replace(/\s*\((?:melee|ranged)\)\s*$/i, "")
		.replace(/\s+[-–—]\s+[^-–—]+$/u, "")
		.trim();
}

/**
 * How many of the last words of two names are the same, as for "World Eaters Terminator Champion" and "Terminator
 * Champion".
 */
export function countSameEnding(a: string, b: string): number {
	const first = toLooseWords(a);
	const second = toLooseWords(b);
	let same = 0;
	while (
		same < Math.min(first.length, second.length) &&
		first[first.length - 1 - same] === second[second.length - 1 - same]
	) {
		same++;
	}
	return same;
}
