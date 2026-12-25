import type { Catalogue } from "@/catalogue/types";
import { matchList } from "./match";
import { readList } from "./read";
import type { StoredList } from "./stored";
import type { ReadList } from "./types";
import { isYellowscribeCode, readYellowscribe } from "./yellowscribe";

/** Why a list couldn't be imported, in words for the player. */
export class ImportError extends Error {}

/** Reads what the player pasted: the text of a list, or a code that Yellowscribe keeps one under. */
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
	catalogue: Pick<Catalogue, "units" | "detachments">,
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

/**
 * A list's id only has to differ from the player's other lists, in the browser and in their account, so a short random id
 * is enough, also where crypto.randomUUID() is missing.
 */
function createId(): string {
	return Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");
}
