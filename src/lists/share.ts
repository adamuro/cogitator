import type { Catalogue, Unit } from "@/catalogue/types";
import type { ImportedList } from "./match";
import { toKey } from "./names";
import { MAX_LIST_NAME_LENGTH, type StoredList } from "./stored";
import type { ReadItem, ReadList, ReadUnit } from "./types";

/**
 * A link has all of a list in it, so that nobody needs an account for it. It stays short, since it doesn't spell out the
 * names of the catalogue: a few characters made from the letters of a name stand for it, which they still do after an
 * update of the units, wherever that puts it. The code of a link is made of words of letters and digits with "-" between
 * them, which chat apps leave as they are:
 *
 * 1. The name of the list, its id, and then the names that the catalogue doesn't have, each on a line, as one big number.
 * 2. The version of this format, what all of the rest adds up to, and then the army and its detachments.
 * 3. A word for each unit: its name, how many models it has, its models, weapons and wargear, each followed by how many
 *    there are, and its enhancement. Units that are attached to each other have "_" between their words.
 */
const VERSION = "1";

const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
const BASE = DIGITS.length;

/** How many characters stand for the name of a unit, an army or a detachment. */
const NAME_LENGTH = 4;
/** How many stand for the name of something that a unit has, which only has a few others to be told from. */
const ITEM_LENGTH = 3;
/** How many characters say what the rest adds up to. */
const CHECK_LENGTH = 2;

/** Comes before the place of a name among those that the link spells out, instead of characters made from the name. */
const SPELLED = "0";
/** Comes before the characters of an enhancement, which have no number after them. */
const ENHANCEMENT = "1";
/** How many digits have a meaning of their own, as these two have, so that the characters of no name start with them. */
const RESERVED = 2;

/** The longest name that a link spells out, apart from that of the list. */
const MAX_NAME_LENGTH = 100;

/** What the address of a link to a list starts with. */
export const LIST_PATH = "/list/";

/** The address of a link to a list, from the code of the list. */
export function getListPath(code: string): string {
	return `${LIST_PATH}${code}`;
}

/** The code of the list in the address of a link to it, or undefined for any other address. */
export function readListPath(pathname: string): string | undefined {
	const [, code] = /^\/list\/([^/]+)$/.exec(pathname) ?? [];
	return code;
}

/** A list as a link has it. */
export interface SharedList {
	/** What the player who shared it calls it. */
	name: string;
	/** The id that it has with them, so that all of their devices know it again. */
	id: string;
	/** Its army, its detachments and its units, in the names of the catalogue. */
	list: ReadList;
}

type Names = Pick<Catalogue, "units" | "detachments">;

/**
 * Turns a list into the code of a link, which openList() turns back into one that matchList() makes the same units of.
 */
export function shareList(
	{ id, name }: Pick<StoredList, "id" | "name">,
	{ army, detachments, units, missing }: ImportedList,
	catalogue: Names,
): string {
	const names = indexNames(catalogue);
	const spelled = [toLine(name, MAX_LIST_NAME_LENGTH), id];
	/** Spells a name out if its characters stand for no name of the catalogue, or for another one. */
	const writeName = (name: string, index: Index, length: number) => {
		const code = toCode(name, length);
		const found = index.get(code);
		if (found !== undefined && toKey(found) === toKey(name)) return code;
		const line = toLine(name, MAX_NAME_LENGTH);
		if (!spelled.includes(line)) spelled.push(line);
		return SPELLED + toDigits(spelled.indexOf(line), length - 1);
	};

	const organised = catalogue.detachments
		.filter(({ id }) => detachments.includes(id))
		.map(getName);
	const about = [...(army ? [army] : []), ...organised];
	const enhancements = names.getEnhancements(organised);
	const writeUnit = ({ name, size = 0, items, enhancement }: ReadUnit) => {
		const own = names.getItems(name);
		return [
			writeName(name, names.units, NAME_LENGTH),
			writeCount(size),
			...items.flatMap((item) => [
				writeName(item.name, own, ITEM_LENGTH),
				writeCount(item.count),
			]),
			...(enhancement
				? [ENHANCEMENT, writeName(enhancement, enhancements, ITEM_LENGTH)]
				: []),
		].join("");
	};

	const rest = [
		about.map((name) => writeName(name, names.about, NAME_LENGTH)).join(""),
		...units.map(({ named }) => named.map(writeUnit).join("_")),
		...missing.map((name) => writeUnit({ name, items: [] })),
	].join("-");
	const text = writeText(spelled.join("\n"));
	return `${text}-${VERSION}${getCheck(text, rest)}${rest}`;
}

/** Reads the list of a link. Throws if it's broken, such as one that an app has cut off. */
export function openList(code: string, catalogue: Names): SharedList {
	const [text = "", head = "", ...words] = code.split("-");
	const start = VERSION.length + CHECK_LENGTH;
	const rest = [head.slice(start), ...words].join("-");
	if (head.slice(0, start) !== VERSION + getCheck(text, rest)) {
		throw new Error("The link has no list.");
	}

	const names = indexNames(catalogue);
	const spelled = readText(text)
		.split("\n")
		.map((name) => toLine(name, MAX_LIST_NAME_LENGTH));
	const [name = "", id = ""] = spelled;
	/** The name that the characters stand for, or undefined if an update has removed it. */
	const readName = (characters: string, index: Index) =>
		characters.startsWith(SPELLED)
			? spelled[fromDigits(characters.slice(1))]
			: index.get(characters);

	const about: string[] = [];
	for (let place = start; place < head.length; place += NAME_LENGTH) {
		const characters = head.slice(place, place + NAME_LENGTH);
		const name = readName(characters, names.about);
		if (name) about.push(name);
	}
	const enhancements = names.getEnhancements(about);
	const readUnit = (word: string): ReadUnit => {
		let place = 0;
		const take = (length: number) => {
			place += length;
			return word.slice(place - length, place);
		};
		// Names that an update has removed are still told as missing.
		const name = readName(take(NAME_LENGTH), names.units) ?? "Unknown unit";
		const own = names.getItems(name);
		const size = readCount(take);
		const items: ReadItem[] = [];
		let enhancement: string | undefined;
		while (place < word.length) {
			if (word[place] === ENHANCEMENT) {
				take(ENHANCEMENT.length);
				enhancement = readName(take(ITEM_LENGTH), enhancements);
				if (!enhancement) items.push({ name: "Unknown enhancement", count: 1 });
			} else {
				const item = readName(take(ITEM_LENGTH), own) ?? "Unknown weapon";
				items.push({ name: item, count: readCount(take) });
			}
		}
		return {
			name,
			...(size > 0 && { size }),
			items,
			...(enhancement && { enhancement }),
		};
	};

	const units = words.flatMap((word, group) => {
		const attached = word.split("_").map(readUnit);
		return attached.length > 1
			? attached.map((unit) => ({ ...unit, group }))
			: attached;
	});
	return { id, name, list: { about, units } };
}

/** Names by the characters that stand for them. */
type Index = ReadonlyMap<string, string>;

/** The names that links have characters for. */
function indexNames({ units, detachments }: Names) {
	// Several armies can have units of the same name.
	const byName = new Map<string, Unit[]>();
	for (const unit of units) {
		const key = toKey(unit.name);
		const same = byName.get(key);
		if (same) same.push(unit);
		else byName.set(key, [unit]);
	}
	const armies = new Set(units.flatMap((unit) => unit.armies));
	return {
		/** Those of the armies and of their detachments. */
		about: toIndex([...armies, ...detachments.map(getName)], NAME_LENGTH),
		units: toIndex(units.map(getName), NAME_LENGTH),
		/** Those of what the units of a name can have. */
		getItems: (name: string) => {
			const same = byName.get(toKey(name)) ?? [];
			const items = same.flatMap(({ models, weapons, wargear = [] }) => [
				...models,
				...weapons,
				...wargear,
			]);
			return toIndex(items.map(getName), ITEM_LENGTH);
		},
		/** Those of the enhancements that detachments have, by the names of the detachments. */
		getEnhancements: (organised: string[]) => {
			const enhancements = detachments
				.filter(({ name }) => organised.includes(name))
				.flatMap((detachment) => detachment.enhancements);
			return toIndex(enhancements.map(getName), ITEM_LENGTH);
		},
	};
}

function getName({ name }: { name: string }): string {
	return name;
}

/** Of several names with the same characters, the first one has them, and links spell out the others. */
function toIndex(names: string[], length: number): Index {
	const index = new Map<string, string>();
	for (const name of names) {
		const code = toCode(name, length);
		if (!index.has(code)) index.set(code, name);
	}
	return index;
}

/** The characters that stand for a name, whatever its case and punctuation are. */
function toCode(name: string, length: number): string {
	const hash = toHash(toKey(name));
	const free = BASE - RESERVED;
	return (
		DIGITS.charAt(RESERVED + (hash % free)) +
		toDigits(Math.floor(hash / free), length - 1)
	);
}

/** What a link without this adds up to, which tells whether all of it is there. */
function getCheck(text: string, rest: string): string {
	return toDigits(toHash(`${text}-${rest}`), CHECK_LENGTH);
}

/** A number of 32 bits from a text, which is quite another one for nearly the same text (FNV-1a). */
function toHash(text: string): number {
	let hash = 2166136261;
	for (let index = 0; index < text.length; index++) {
		hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
	}
	return hash >>> 0;
}

/** The last digits of a number. */
function toDigits(number: number, length: number): string {
	let digits = "";
	for (let left = number; digits.length < length; ) {
		digits = DIGITS.charAt(left % BASE) + digits;
		left = Math.floor(left / BASE);
	}
	return digits;
}

function fromDigits(digits: string): number {
	return [...digits].reduce(
		(number, digit) => number * BASE + DIGITS.indexOf(digit),
		0,
	);
}

/** The highest digit, which has another one after it that's added to it. */
const MORE = BASE - 1;
/** Far more than a unit has of anything. */
const MAX_COUNT = 999;

/** How many there are of something, which is a single digit up to 60. */
function writeCount(count: number): string {
	const number = Math.min(Math.max(Math.round(count) || 0, 0), MAX_COUNT);
	return (
		DIGITS.charAt(MORE).repeat(Math.floor(number / MORE)) +
		DIGITS.charAt(number % MORE)
	);
}

function readCount(take: (length: number) => string): number {
	let count = 0;
	let digit: number;
	do {
		digit = fromDigits(take(1));
		count += digit;
	} while (digit === MORE);
	return count;
}

/** A name on one line, and no longer than it needs to be. */
function toLine(name: string, maxLength: number): string {
	return name.replace(/\s+/g, " ").trim().slice(0, maxLength).trim();
}

/** Any text in letters and digits, as the number that its bytes make together. */
function writeText(text: string): string {
	let number = 0n;
	for (const byte of new TextEncoder().encode(text)) {
		number = number * 256n + BigInt(byte);
	}
	let digits = "";
	for (; number > 0n; number /= BigInt(BASE)) {
		digits = DIGITS.charAt(Number(number % BigInt(BASE))) + digits;
	}
	return digits;
}

function readText(digits: string): string {
	let number = 0n;
	for (const digit of digits) {
		number = number * BigInt(BASE) + BigInt(DIGITS.indexOf(digit));
	}
	const bytes: number[] = [];
	for (; number > 0n; number /= 256n) bytes.push(Number(number % 256n));
	return new TextDecoder().decode(Uint8Array.from(bytes.reverse()));
}
