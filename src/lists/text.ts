import type { ReadItem, ReadList, ReadUnit } from "./types";

/** A line of a list, without its bullet. */
interface Line {
	text: string;
	/** The column of its bullet, or of its text if it has none. */
	column: number;
	/** The column that its text starts in. */
	textColumn: number;
	bulleted: boolean;
}

/** Bullets of lists, and the stars and dashes that some places make of them. */
const BULLET = /^( *)(?:([•◦●○▪▫■□‣⁃∙·])|([*-])(?= ))\s*/u;
/** A bullet after other text, where copying a list lost its line breaks. */
const INNER_BULLET = /(?<=\S) +(?=[•◦])/u;
/** Lines of plus signs, around the summary at the top of some exports. A single one is an empty line in it. */
const FENCE = /^\+{3,}$/;
/** A unit with its points, as in "10x Chaos Terminators (350 pts)", which can name what it has after a colon. */
const UNIT =
	/^(?:([a-z]+\d+):\s*)?(?:(\d+)\s*x\s+)?([^\s([+#].*?)[\s:-]*[([]\s*(\d[\d .,]*?)\s*(?:pts?|points?)\s*[)\]]\s*:?\s*(.*)$/i;
/** The size of a game, which some exports write like a unit, as in "Strike Force (2,000 Points)". */
const BATTLE_SIZE = /^(?:combat patrol|incursion|strike force|onslaught)\b/i;
/** An enhancement that's named as one, as in "Enhancements: Artificer Armour" or "E: The Endless Gift". */
const NAMED_ENHANCEMENT = /^(?:enhancements?|e)\s*:\s*(.+)$/i;
/** An enhancement with what it adds to the points, as in "Artificer Armour (+15 pts)". */
const ENHANCEMENT_COST =
	/^(.+?)\s*[([]\s*\+\s*\d+\s*(?:pts?|points?)\s*[)\]]$/i;
/** A name with a cost, which only enhancements have, as in "Preyslayer's Mantle [15 pts]". */
const COST = /^(.+?)\s*[([]\s*\+?\s*\d+\s*(?:pts?|points?)\s*[)\]]$/i;
/** What models have, as in "6 with Bolt pistol, Boltgun". */
const WITH = /^(\d+)\s+with\s+(.+)$/i;
/** Models and what they have, as in "4x Intercessor: Bolt rifle, Bolt pistol". */
const MODELS = /^(?:(\d+)\s*x\s+)?([^:]+?)\s*:\s*(.*)$/i;
/** Models and what they have, as in "1 Land Raider with Armoured tracks, 2x Godhammer lascannon". */
const MODELS_WITH = /^(\d+)\s*x?\s+(.+?)\s+with\s+(.+)$/i;
/** So many of something, as in "2x Godhammer lascannon". */
const COUNTED = /^(\d+)\s*[x×]\s+(.+)$/i;
/** A heading such as "CHARACTERS" or "Battleline:", which comes before units. */
const SECTION = /^(?:[A-Z][A-Z '’&/-]*|[A-Z][A-Za-z '’&/-]*:)$/;
/** A summary line such as "Faction: World Eaters", by what it says. */
const SUMMARY: [RegExp, "name" | "about" | "enhancement"][] = [
	[/^list name$/i, "name"],
	[/^(?:faction keyword|factions?(?: used)?|army|chapter)$/i, "about"],
	[/^detachments?(?: used)?$/i, "about"],
	[/^enhancements?$/i, "enhancement"],
];
/** Lines that say how the list was made. */
const EXPORTED = /^exported with\b/i;

/**
 * Reads the text of a list: the export of the Warhammer 40,000 app, the text exports of New Recruit and other list
 * builders, and copies of those that lost their line breaks or bullets on the way.
 */
export function readText(text: string): ReadList {
	const list: ReadList = { about: [], units: [] };
	const lines = toLines(text);
	/** Enhancements that the summary names, by the labels of their units, such as "Char2". */
	const enhancements = new Map<string, string>();
	const labels = new Map<ReadUnit, string>();
	let unit: ReadUnit | undefined;
	let items: { line: Line; item: ReadItem }[] = [];
	let group: number | undefined;
	let groups = 0;
	let isFenced = false;
	let isFirst = true;
	let isAfterBlank = false;
	let lastKey: string | undefined;

	const readSummary = (key: string, value: string): boolean => {
		const [, kind] = SUMMARY.find(([pattern]) => pattern.test(key)) ?? [];
		if (!kind || !/\p{Letter}/u.test(value)) return kind !== undefined;
		if (kind === "name") list.name = value;
		if (kind === "about") list.about.push(value);
		if (kind === "enhancement") {
			const [, name, label] =
				/^(.+?)\s*\(on\s+([a-z]+\d+)\b/i.exec(value) ?? [];
			if (name && label) enhancements.set(label.toLowerCase(), name);
		}
		return true;
	};
	const place = (line: Line, item: ReadItem, isParent: boolean) => {
		if (!unit) return;
		// A line without a bullet goes on with the list that it lines up with.
		if (!line.bulleted) {
			for (let index = items.length - 1; index >= 0; index--) {
				if (items[index]?.line.textColumn === line.textColumn) {
					items.length = index;
					break;
				}
			}
		}
		while (
			items.length > 0 &&
			(items.at(-1)?.line.column ?? 0) >= line.column
		) {
			items.pop();
		}
		const parent = items.at(-1)?.item;
		if (parent) parent.items = [...(parent.items ?? []), item];
		else unit.items.push(item);
		if (isParent) items.push({ line, item });
	};

	for (const [index, line] of lines.entries()) {
		const { text } = line;
		if (!text) {
			isAfterBlank = true;
			continue;
		}
		if (FENCE.test(text)) {
			isFenced = !isFenced;
			continue;
		}
		if (isFenced || (!unit && text.startsWith("+"))) {
			const value = text.replace(/^\+\s*/, "");
			if (value.startsWith("&")) {
				if (lastKey) readSummary(lastKey, value.slice(1).trim());
				continue;
			}
			const [, key, rest] = /^([^:]+?)\s*:\s*(.*)$/.exec(value) ?? [];
			if (key && rest !== undefined) {
				lastKey = key;
				readSummary(key, rest);
			}
			continue;
		}
		const wasFirst = isFirst;
		isFirst = false;
		const wasAfterBlank = isAfterBlank;
		isAfterBlank = false;
		if (EXPORTED.test(text)) continue;

		if (!line.bulleted) {
			if (text.startsWith("#") || SECTION.test(text)) {
				unit = undefined;
				group = undefined;
				continue;
			}
			if (/^attached units$/i.test(text)) continue;
			if (/^attached unit\s*\d+$/i.test(text)) {
				unit = undefined;
				group = ++groups;
				continue;
			}
			const [, key, value] = /^([^:]+?)\s*:\s*(.+)$/.exec(text) ?? [];
			if (
				key &&
				value &&
				!NAMED_ENHANCEMENT.test(text) &&
				readSummary(key, value)
			) {
				continue;
			}
			if (BATTLE_SIZE.test(text)) {
				list.about.push(text);
				continue;
			}
			const header = UNIT.exec(text);
			if (header) {
				const [, label, size, name = "", points = "", rest = ""] = header;
				// The first line can be the name of the list, with the points of the whole army, but not one that says
				// what a unit has, as in "Char1: 1x Captain (95 pts): Bolt Pistol".
				const isTitle =
					wasFirst &&
					!label &&
					!size &&
					!rest &&
					!isItem(lines.slice(index + 1).find((next) => next.text));
				if (isTitle) {
					list.name = name;
					list.about.push(name);
					continue;
				}
				unit = {
					name,
					points: Number(points.replace(/[ .,]/g, "")),
					...(size && { size: Number(size) }),
					items: [],
					...(group !== undefined && { group }),
				};
				unit.items = readInline(rest, Number(size ?? 1), unit);
				if (label) labels.set(unit, label.toLowerCase());
				list.units.push(unit);
				items = [];
				continue;
			}
			// Text without a bullet after an empty line isn't part of a unit, but can say what the army is.
			if (!unit || (wasAfterBlank && !isItem(line))) {
				if (list.units.length === 0) list.about.push(text);
				continue;
			}
		}
		if (unit) readItemLine(line, unit, place);
	}

	for (const [labelled, label] of labels) {
		const enhancement = enhancements.get(label);
		if (enhancement && !labelled.enhancement)
			labelled.enhancement = enhancement;
	}
	return list;
}

/** Reads a line of a unit: models and what they have, a weapon or wargear, its enhancement, or another choice. */
function readItemLine(
	line: Line,
	unit: ReadUnit,
	place: (line: Line, item: ReadItem, isParent: boolean) => void,
) {
	const { text } = line;
	if (/^attached as\b/i.test(text)) return;

	const [, named] = NAMED_ENHANCEMENT.exec(text) ?? [];
	const [, costed] = (!COUNTED.test(text) && ENHANCEMENT_COST.exec(text)) || [];
	const enhancement = named?.replace(ENHANCEMENT_COST, "$1") ?? costed;
	if (enhancement) {
		unit.enhancement = enhancement.trim();
		return;
	}

	const withLine = WITH.exec(text);
	if (withLine) {
		for (const item of readInline(text, 1, unit)) place(line, item, false);
		return;
	}
	const models = MODELS.exec(text) ?? MODELS_WITH.exec(text);
	if (models) {
		const [, count = "1", name = "", rest = ""] = models;
		const item = {
			name,
			count: Number(count),
			items: readInline(rest, Number(count), unit),
		};
		place(line, item, true);
		return;
	}
	const counted = COUNTED.exec(text);
	if (counted) {
		place(line, { name: counted[2] ?? "", count: Number(counted[1]) }, true);
		return;
	}
	const names = splitNames(text);
	for (const name of names) place(line, { name, count: 1 }, names.length === 1);
}

/**
 * Reads what models have, as in "Bolt pistol, 2x Boltgun" for each of them, or "9 with Bolt pistol, Hallowed Mace",
 * with how many there are of each in all. A name with a cost, as in "Preyslayer's Mantle [15 pts]", is the
 * enhancement of the unit.
 */
function readInline(text: string, models: number, unit: ReadUnit): ReadItem[] {
	const withLine = WITH.exec(text);
	const total = withLine ? Number(withLine[1]) : models;
	const items: ReadItem[] = [];
	for (const piece of splitNames(withLine?.[2] ?? text)) {
		const [, costed] = COST.exec(piece) ?? [];
		const counted = COUNTED.exec(piece);
		if (costed) unit.enhancement ??= costed;
		else if (counted)
			items.push({ name: counted[2] ?? "", count: Number(counted[1]) * total });
		else items.push({ name: piece, count: total });
	}
	return items;
}

/** The names in a list such as "Bolt pistol, Boltgun". Looking them up joins those that have commas themselves. */
function splitNames(text: string): string[] {
	return text
		.split(/\s*,\s*/)
		.map((name) => name.trim())
		.filter((name) => /\p{Letter}/u.test(name));
}

/** Whether a line is part of a unit, rather than a heading or a line about the army. */
function isItem(line: Line | undefined): boolean {
	return (
		line !== undefined &&
		(line.bulleted ||
			/^\d+\s*[x×]?\s/i.test(line.text) ||
			/^(?:enhancements?|attached as)\b/i.test(line.text))
	);
}

/**
 * Splits the text into lines, each with its bullet taken off. Where copying a list lost its line breaks, the bullets
 * and the counts in the middle of a line start lines again.
 */
function toLines(text: string): Line[] {
	const lines: Line[] = [];
	for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
		const expanded = raw
			.replace(/\t/g, "    ")
			.replace(/[\u00a0\u2007\u202f]/g, " ")
			.trimEnd();
		const [first = "", ...rest] = expanded.split(INNER_BULLET);
		const line = toLine(first);
		lines.push(...splitCounts(line));
		// Hollow bullets go under full ones, and both go under a line without a bullet.
		const column = line.bulleted
			? line.column - (first.trimStart().startsWith("◦") ? 2 : 0)
			: line.column + 2;
		for (const piece of rest) {
			const inner = column + (piece.startsWith("◦") ? 2 : 0);
			lines.push(
				...splitCounts({
					...toLine(piece),
					column: inner,
					textColumn: inner + 2,
				}),
			);
		}
	}
	return lines;
}

function toLine(raw: string): Line {
	const bullet = BULLET.exec(raw);
	const indent = raw.length - raw.trimStart().length;
	const text = raw.slice(bullet?.[0].length ?? indent).trim();
	return {
		text,
		column: bullet ? (bullet[1]?.length ?? 0) : indent,
		textColumn: bullet ? bullet[0].length : indent,
		bulleted: bullet !== null,
	};
}

/** Splits a line of several counted names, as in "5x Bolt Pistol 5x Bolt Rifle", into a line for each. */
function splitCounts(line: Line): Line[] {
	if (!COUNTED.test(line.text) || /[,:]|\swith\s/i.test(line.text))
		return [line];
	const [first = "", ...rest] = line.text.split(/\s+(?=\d+\s*[x×]\s)/i);
	return [
		{ ...line, text: first },
		...rest.map((text) => ({
			text,
			column: line.textColumn,
			textColumn: line.textColumn,
			bulleted: false,
		})),
	];
}
