const ENTITIES: Record<string, string> = {
	"&nbsp;": " ",
	"&amp;": "&",
	"&lt;": "<",
	"&gt;": ">",
	"&quot;": '"',
	"&#39;": "'",
};

/** Removes the HTML from a text and uses plain quotes and hyphens. */
export function toPlainText(html: string): string {
	return html
		.replace(/<[^>]+>/g, " ")
		.replace(/&[a-z0-9#]+;/g, (entity) => ENTITIES[entity] ?? " ")
		.replace(/[‘’]/g, "'")
		.replace(/[‐‑–—]/g, "-")
		.replace(/\s+/g, " ")
		.replace(/ ([.,:;])/g, "$1")
		.trim();
}

/** Makes names comparable, e.g. "2 Heavy Bolters" and "heavy bolter" both become "heavy bolter". */
export function normaliseName(name: string): string {
	return toPlainText(name)
		.toLowerCase()
		.replace(/\(.*?\)/g, "")
		.replace(/[^\p{Letter}\d' ]/gu, " ")
		.replace(/^\d+ /, "")
		.replace(/ (model|models|only|epic hero)$/, "")
		.replace(/men\b/g, "man")
		.replace(/ies\b/g, "y")
		.replace(/knives\b/g, "knife")
		.replace(/(?<![s'])s\b/g, "")
		.replace(/\s+/g, " ")
		.trim();
}

/** Finds the names mentioned in a text. Longer names win, so a "heavy flamer" isn't a "flamer". */
export function findNames(text: string, names: string[]): string[] {
	let rest = ` ${normaliseName(text)} `;
	return [...names]
		.sort((a, b) => b.length - a.length)
		.filter((name) => {
			const mention = ` ${normaliseName(name)} `;
			if (!rest.includes(mention)) return false;

			rest = rest.replaceAll(mention, " | ");
			return true;
		});
}

export function capitalise(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Turns names in capitals, such as "CADIAN COMMANDER", into "Cadian Commander". */
export function toTitleCase(name: string): string {
	if (name !== name.toUpperCase()) return capitalise(name);
	return name
		.toLowerCase()
		.replace(/(^|[\s-])\S/g, (start) => start.toUpperCase());
}
