import { isRosterJson, readRosterJson, readRosterXml } from "./roster";
import { readText } from "./text";
import type { ReadList } from "./types";
import { isYellowscribeArmy, readYellowscribe } from "./yellowscribe";
import { isZip, unzip } from "./zip";

/**
 * Reads a list in any format that's known, by what it looks like: a roster of BattleScribe or New Recruit as a .rosz
 * or .ros file or as JSON, a list that Yellowscribe kept, or the text of a list. Throws if it isn't a list.
 */
export async function readList(input: string | Uint8Array): Promise<ReadList> {
	const text = typeof input === "string" ? input : await toText(input);
	const list = readListText(text.replace(/^\uFEFF/, "").trim());
	if (list.units.length === 0) throw new Error("The list has no units.");
	return list;
}

function readListText(text: string): ReadList {
	if (text.startsWith("<")) return readRosterXml(text);
	if (text.startsWith("{")) {
		const value: unknown = JSON.parse(text);
		if (isYellowscribeArmy(value)) return readYellowscribe(value);
		if (isRosterJson(value)) return readRosterJson(value);
		throw new Error("The file isn't a list.");
	}
	return readText(text);
}

/** The text of a file, or of the roster in a zip archive. */
async function toText(bytes: Uint8Array): Promise<string> {
	if (!isZip(bytes)) return new TextDecoder().decode(bytes);
	const entries = await unzip(bytes);
	const roster = entries.find(({ name }) => /\.ros$/i.test(name)) ?? entries[0];
	if (!roster) throw new Error("The archive is empty.");
	return new TextDecoder().decode(roster.bytes);
}
