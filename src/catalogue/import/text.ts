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

/**
 * Turns the HTML of a rule into text to show, with each paragraph, heading and list item on a line of its own, and
 * "• " before each list item. Each row of a table with several columns is a line, with "|" before each cell. The name
 * above a core rule, its flavour text, its pictures and the numbers of rules are left out, and so are the boxes that
 * show a characteristic which the rule changes, because the rule says it again.
 */
export function toRulesText(html: string): string {
	return writeRows(
		writeDice(html)
			.replace(/<div class="abName">.*?<\/div>/g, "")
			// Headings in core rules have their numbers, and some rules have marks where answers to questions go.
			.replace(/<span class="h_number">.*?<\/span>|\$FAQ\$/g, "")
			.replace(/<p class="[^"]*ShowFluff[^"]*">.*?<\/p>/g, "")
			.replace(/<div class="dsCharWrap".*?dsCharValue.*?(?:<\/div>){4}/gs, "")
			.replace(
				/<div class="cruWarpChargeName">(.*?)<\/div>\s*<div class="cruWarpChargeTS">\s*<div class="cruWarpChargeTSNumber">(.*?)<\/div>/gs,
				(_, name: string, value: string) =>
					`${toTitleCase(toPlainText(name))} ${value}`,
			)
			// The names of orders, plagues and the like are headings.
			.replace(
				/<p\b[^>]*\bimpact18\b[^>]*>(.*?)<\/p>/gs,
				(_, name: string) => `<p>${toPlainText(name).toUpperCase()}</p>`,
			),
	)
		.replace(/<li\b[^>]*>/gi, "\n• ")
		.replace(
			/<br\s*\/?>|<\/?(?:p|div|ul|ol|li|table|tbody|tr|td|h\d)\b[^>]*>/gi,
			"\n",
		)
		.split("\n")
		.map((line) =>
			toPlainText(line)
				.replace(/\s*\(\s*\d+(?:\.\d+)+\s*\)|\s*\( \d+ \)/g, "")
				// Keywords are marked up, so "OFFICER's" and "(excluding VEHICLES)" came apart.
				.replace(/(\w) 's\b/g, "$1's")
				.replace(/\( (?=\S)/g, "(")
				.replace(/(?<=\S) \)/g, ")"),
		)
		.filter((line) => line && line !== "•")
		.join("\n");
}

const DICE_COUNTS = ["", "", "Double ", "Triple "];

/**
 * Writes out dice that are drawn: "1-2" for the faces of a roll on a table, "Double 4+" for two dice that roll 4+, and
 * the numbers of abilities that a roll picks.
 */
export function writeDice(html: string): string {
	return (
		html
			.replace(/(?:<img[^>]*\/d[1-6]\.png"[^>]*>(?:&nbsp;|\s)*)+/g, (run) => {
				const faces = [...run.matchAll(/\/d([1-6])\.png"/g)].map(
					([, face]) => face,
				);
				return `${faces.length > 1 ? `${faces[0]}-${faces.at(-1)}` : faces[0]} `;
			})
			.replace(
				/(?:<div class="cruD([1-6])w?"><\/div>)+/g,
				(run, face: string) =>
					`${DICE_COUNTS[run.split("cruD").length - 1] ?? ""}${face}`,
			)
			.replace(/<div class="cruPlusw?"><\/div>/g, "+")
			.replace(/<div class="cruORw?"><\/div>/g, " or ")
			// Abilities that a roll picks have their number after their name, which goes first: "1. DESPAIR".
			.replace(
				/<span>([^<]*)<\/span><span><div class="cruD6wrap">(?:([1-6])|[^<]*)<\/div><\/span>/g,
				(_, name: string, face?: string) => (face ? `${face}. ${name}` : name),
			)
	);
}

/**
 * Puts each row of a table with several columns on a line, with "|" before each cell. Rows of a single cell are left
 * alone, because some tables only lay out paragraphs, and empty rows are left out.
 */
function writeRows(html: string): string {
	return html.replace(
		/<tr\b[^>]*>((?:(?!<\/?tr\b).)*)<\/tr>/gs,
		(row, content: string) => {
			const cells = [...content.matchAll(/<t[dh]\b[^>]*>(.*?)<\/t[dh]>/gs)].map(
				([, cell = ""]) => toPlainText(cell),
			);
			if (cells.length < 2) return row;
			return cells.some(Boolean) ? `\n| ${cells.join(" | ")}\n` : "";
		},
	);
}

/** The names so far, since the import compares the same ones millions of times. */
const comparable = new Map<string, string>();

/** Makes names comparable, e.g. "2 Heavy Bolters" and "heavy bolter" both become "heavy bolter". */
export function normaliseName(name: string): string {
	const known = comparable.get(name);
	if (known !== undefined) return known;

	const normalised = toPlainText(name)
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
	comparable.set(name, normalised);
	return normalised;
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

/** Words that stay in lower case in the middle of a name, as in "Armour of Contempt". */
const MINOR_WORDS =
	/(?<=.)\b(?:a|an|and|as|at|by|for|from|in|into|of|on|or|the|to|with)\b/gi;

/** Turns the name of a rule in capitals, such as "TWIST OF FATE" or "COMMAND RE-ROLL", into "Twist of Fate". */
export function toRuleName(name: string): string {
	return toTitleCase(toPlainText(name))
		.replace(MINOR_WORDS, (word) => word.toLowerCase())
		.replace("Re-Roll", "Re-roll");
}

/** Turns names in capitals, such as "CADIAN COMMANDER", into "Cadian Commander". */
export function toTitleCase(name: string): string {
	if (name !== name.toUpperCase()) return capitalise(name);
	return name
		.toLowerCase()
		.replace(/(^|[\s-])\S/g, (start) => start.toUpperCase());
}
