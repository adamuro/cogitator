import { formatCount } from "@/battle/outcome";
import type { ReadList, ReadUnit } from "./types";

/** Apps show less of a text than this. */
const MAX_LENGTH = 300;
/** How many units the picture has in one column, which leaves them all of its width. */
const FEW_UNITS = 5;
/** How many lines of a column the picture has room for. */
const MAX_LINES = 7;

/** A unit of a list, with how many of it there are. */
interface CountedUnit {
	/** Its name, and then those of the characters that are attached to it. */
	names: string[];
	count: number;
}

/** What a link to a list shows before it's opened. */
export interface ListPreview {
	/** What the list is for and how big it is, such as "Space Marines · Gladius Task Force · 3 units". */
	about: string;
	/** Each unit once, in the order of the list. */
	units: CountedUnit[];
}

/** Sums up a list for the preview of a link to it. */
export function previewList({ about, units }: ReadList): ListPreview {
	const attached = attachUnits(units);
	const counted = new Map<string, CountedUnit>();
	for (const names of attached) {
		const key = joinNames(names);
		counted.set(key, { names, count: (counted.get(key)?.count ?? 0) + 1 });
	}
	return {
		about: [...about, formatCount(attached.length, "unit")].join(" · "),
		units: [...counted.values()],
	};
}

/**
 * Sums up a list in a text, such as "Space Marines · Gladius Task Force · 3 units: Intercessor Squad + Captain, 2× Chaos
 * Rhino".
 */
export function describeSharedList(list: ReadList): string {
	const { about, units } = previewList(list);
	const all = units.map(({ names, count }) =>
		count > 1 ? `${count}× ${joinNames(names)}` : joinNames(names),
	);
	const text = `${about}: ${all.join(", ")}`;
	return text.length > MAX_LENGTH
		? `${text.slice(0, MAX_LENGTH - 1).trimEnd()}…`
		: text;
}

/** A line of the picture: a unit, a character that's attached to the one above, or how many units it has no room for. */
export interface PreviewLine {
	text: string;
	kind: "unit" | "attached" | "more";
	/** How many there are of a unit, if there's more than one. */
	count?: number;
}

/**
 * Arranges the units of a list in the columns of its picture: one for a few units, and otherwise two. Characters have
 * lines of their own in those, unless there are too many for that.
 */
export function arrangeUnits(units: CountedUnit[]): PreviewLine[][] {
	if (units.length <= FEW_UNITS) return [units.map(toLine)];

	const apart = splitInHalf(units.map(toLines));
	if (apart.every((column) => column.length <= MAX_LINES)) return apart;

	const lines = units.map(toLine);
	const room = 2 * MAX_LINES;
	if (lines.length > room) {
		const left = units
			.slice(room - 1)
			.reduce((sum, { count }) => sum + count, 0);
		lines.splice(room - 1, lines.length, {
			text: `…and ${left} more`,
			kind: "more",
		});
	}
	return splitInHalf(lines.map((line) => [line]));
}

/** A unit with its characters in one line. */
function toLine({ names, count }: CountedUnit): PreviewLine {
	return {
		text: joinNames(names),
		kind: "unit",
		...(count > 1 && { count }),
	};
}

/** A unit and its characters in a line each. */
function toLines({ names: [name = "", ...attached], count }: CountedUnit) {
	return [
		toLine({ names: [name], count }),
		...attached.map((text): PreviewLine => ({ text, kind: "attached" })),
	];
}

/**
 * Puts groups of lines in two columns that are as low as they can be, without splitting a group. The first column is the
 * higher one if they aren't the same.
 */
function splitInHalf(groups: PreviewLine[][]): PreviewLine[][] {
	const getHeight = (columns: PreviewLine[][]) =>
		Math.max(...columns.map((lines) => lines.length));
	return groups
		.map((_, index) => [
			groups.slice(0, index + 1).flat(),
			groups.slice(index + 1).flat(),
		])
		.reduce((best, columns) =>
			getHeight(columns) <= getHeight(best) ? columns : best,
		);
}

function joinNames(names: string[]): string {
	return names.join(" + ");
}

/** The names of each unit of a list, together with those that are attached to it. */
function attachUnits(units: ReadUnit[]): string[][] {
	const attached: string[][] = [];
	const groups = new Map<number, string[]>();
	for (const { name, group } of units) {
		const others = group === undefined ? undefined : groups.get(group);
		if (others) others.push(name);
		else {
			const names = [name];
			if (group !== undefined) groups.set(group, names);
			attached.push(names);
		}
	}
	return attached;
}
