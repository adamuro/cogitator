/** Small letters only, so that "tau" finds the "T'au Empire" and "shield captain" a "Shield-Captain". */
export function simplify(text: string): string {
	return text
		.toLowerCase()
		.normalize("NFD")
		.replaceAll("-", " ")
		.replace(/[^a-z0-9 ]/g, "")
		.replace(/ +/g, " ")
		.trim();
}

/** The singular of a word, since players write "hellblasters" for a "Hellblaster Squad". */
export function toSingular(word: string): string {
	return word
		.replace(/(ss|x|ch|sh)es$/, "$1")
		.replace(/([a-z0-9]{2}[^s])s$/, "$1");
}

/** One letter for those that players mix up, as in "Boyz" and "Kommandos". */
export function toLetters(word: string): string {
	return word.replaceAll("c", "k").replaceAll("z", "s").replaceAll("y", "i");
}

/** How a word sounds in the singular, so that it's found in other spellings, such as "demon", "armor" or "killer". */
export function toSound(word: string): string {
	return toLetters(toSingular(word))
		.replace(/[ao]e/g, "e")
		.replace(/ie|ei/g, "i")
		.replaceAll("ou", "o")
		.replaceAll("ph", "f")
		.replace(/([kg])h/g, "$1")
		.replace(/([a-z])\1+/g, "$1")
		.replace(/([a-z]{2})er$/, "$1a");
}

/** How many mistakes a word can have. Short ones soon turn into others. */
export function getTolerance(word: string): number {
	if (word.length < 4) return 0;
	return word.length < 7 ? 1 : 2;
}

/**
 * Counts the mistakes in a word if another one was meant, or its beginning, since the player can still be typing. A
 * letter that's missing, one too many, another one and two that are swapped are one mistake each. The first letter
 * counts twice, as it's rarely wrong.
 *
 * @param limit How many are of interest. Beyond that, the number doesn't have to be exact.
 */
export function countMistakes(
	typed: string,
	meant: string,
	limit: number,
): number {
	const first = typed[0] === meant[0] ? 0 : 1;
	if (first === limit || typed.length - meant.length > limit) return Infinity;

	// Each row has the mistakes in the letters so far, by how many letters of the other word they stand for.
	const length = Math.min(meant.length, typed.length + limit);
	let earlier: number[] = [];
	let last = Array.from({ length: length + 1 }, (_, index) => index);
	for (let i = 0; i < typed.length; i++) {
		const row = [i + 1];
		for (let j = 0; j < length; j++) {
			const isSwapped = typed[i] === meant[j - 1] && typed[i - 1] === meant[j];
			row.push(
				Math.min(
					(last[j] ?? 0) + (typed[i] === meant[j] ? 0 : 1),
					(last[j + 1] ?? 0) + 1,
					(row[j] ?? 0) + 1,
					isSwapped ? (earlier[j - 1] ?? Infinity) + 1 : Infinity,
				),
			);
		}
		[earlier, last] = [last, row];
	}
	return Math.min(...last) + first;
}
