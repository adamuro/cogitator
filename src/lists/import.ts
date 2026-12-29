import type { Catalogue, DetailsCatalogue } from "@/catalogue/types";
import { readLink } from "@/lib/links";
import { type ImportedList, matchList } from "./match";
import { readList } from "./read";
import { openList, shareList } from "./share";
import { LIST_ID, type StoredList } from "./stored";
import type { ReadList } from "./types";
import { isYellowscribeCode, readYellowscribe } from "./yellowscribe";

/** Why a list couldn't be imported, in words for the player. */
export class ImportError extends Error {}

type Names = Pick<Catalogue, "units" | "detachments">;

/** Makes a list of what the player pasted, which can also be a link that another player shared. */
export async function importPasted(
	text: string,
	catalogue: Names,
): Promise<StoredList> {
	const code = readPastedLink(text);
	if (!code) return toStoredList(await readPasted(text), catalogue);
	try {
		return openLink(code, catalogue);
	} catch {
		throw new ImportError("The list in this link couldn't be opened.");
	}
}

/** The code of the list that a link opens, or undefined if the text is anything else. */
function readPastedLink(text: string): string | undefined {
	try {
		const link = readLink(new URL(text.trim()));
		return link?.kind === "list" ? link.code : undefined;
	} catch {
		return undefined;
	}
}

/** Reads the text of a list, or the list that Yellowscribe keeps under a code. */
export async function readPasted(
	text: string,
	getYellowscribe: (code: string) => Promise<unknown> = fetchYellowscribe,
): Promise<ReadList> {
	if (!isYellowscribeCode(text)) return readOrFail(text);
	const list = readYellowscribe(await getYellowscribe(text.trim()));
	if (list.units.length === 0) throw new ImportError(UNREADABLE);
	return list;
}

/** Far more than a list takes, in bytes. */
const MAX_FILE_SIZE = 20_000_000;

/** Reads a file of a list, such as a .rosz file. */
export async function readFile(file: Blob): Promise<ReadList> {
	// Phones offer every file, and may not have enough memory to read one like a video.
	if (file.size > MAX_FILE_SIZE) throw new ImportError(UNREADABLE);
	return readOrFail(new Uint8Array(await file.arrayBuffer()));
}

const UNREADABLE = "This isn't a list that Cogitator can read.";

async function readOrFail(input: string | Uint8Array): Promise<ReadList> {
	try {
		return await readList(input);
	} catch {
		throw new ImportError(UNREADABLE);
	}
}

/** Gets a list from Yellowscribe through the app's server, since browsers can't ask Yellowscribe themselves. */
export async function fetchYellowscribe(code: string): Promise<unknown> {
	let response: Response;
	try {
		response = await fetch(
			`/api/yellowscribe?code=${encodeURIComponent(code)}`,
		);
	} catch {
		throw new ImportError("Importing from Yellowscribe needs a connection.");
	}
	if (response.status === 404) {
		throw new ImportError(
			"Yellowscribe has no list with this code. Its codes last ten minutes.",
		);
	}
	if (!response.ok) {
		throw new ImportError("Yellowscribe can't be reached right now.");
	}
	return response.json();
}

/**
 * The list as the browser keeps it, with what the app calls it, once its units have been found in the catalogue.
 * Throws if none of them are there.
 */
export function toStoredList(
	list: ReadList,
	catalogue: Names,
	importedAt = new Date(),
): StoredList {
	const { name, army, units } = matchList(list, catalogue);
	if (units.length === 0) {
		throw new ImportError("None of the units of this list are in Cogitator.");
	}
	return {
		id: createId(),
		importedAt: importedAt.toISOString(),
		name,
		...(army && { army }),
		size: units.length,
		list,
	};
}

/** Opens the list of a link. Throws if it's broken. */
export function openLink(code: string, catalogue: Names): StoredList {
	const { id, name, list } = openList(code, catalogue);
	const stored = toStoredList({ ...list, ...(name && { name }) }, catalogue);
	return {
		...stored,
		// The player's account would refuse any other one.
		id: LIST_ID.test(id) ? id : stored.id,
		name: name || stored.name,
	};
}

/**
 * Finds a list among those that the player has: the one with its id, such as one that they shared themselves or kept from
 * a link, or one with the same units, set up the same, and the name that it has now or came with, such as one that they
 * imported before. Lists that only differ in their names stay apart, since the names tell the player which is which.
 * @param lists Those that the player has, after the one of a link, if they opened one.
 */
export function findSame(
	list: StoredList,
	lists: StoredList[],
	catalogue: Names,
	details?: DetailsCatalogue,
): StoredList | undefined {
	const itself = lists.find(({ id }) => id === list.id);
	if (itself) return itself;

	// Looking up all of their units would take phones seconds.
	const alike = lists.filter(
		({ army, size }) => army === list.army && size === list.size,
	);
	if (alike.length === 0) return undefined;
	const match = (other: StoredList) =>
		matchList(other.list, catalogue, details);
	const write = (matched: ImportedList) =>
		shareList({ id: "", name: "" }, matched, catalogue);
	const code = write(match(list));
	const same = alike.filter((other) => {
		const matched = match(other);
		return (
			[other.name, matched.name].includes(list.name) && write(matched) === code
		);
	});
	// The player's own ones are better than the one of a link, which comes first.
	return same.at(-1);
}

/**
 * A list's id only has to differ from the player's other lists, in the browser and in their account, so a short random id
 * is enough, also where crypto.randomUUID() is missing. Links to the list have it in them, which keeps them short too.
 */
function createId(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) =>
		(byte % 36).toString(36),
	).join("");
}
