import { isEqual, type Json } from "@/lib/patch";
import { MAX_NAME_LENGTH } from "@/lib/saved-fights";
import { isSharedFight, type SharedFight } from "./share";
import type { Battle } from "./types";
import { getUnitName } from "./unit";

/** A fight that the player saved, in their browser or in their account. */
export interface SavedFight {
	/** The same in the browser and in the account, so that moving a fight there twice saves it once. */
	id: string;
	/** Who fights whom, such as "Intercessor Squad vs Boyz". */
	name: string;
	fight: SharedFight;
	/** When it was saved, or when another fight took its place. */
	createdAt: Date;
}

/** The ids that crypto.randomUUID() gives, which the account takes over. */
const ID =
	/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Saves a fight in a list of them, with a new id, as the newest one. */
export function addSavedFight(
	fights: SavedFight[],
	name: string,
	fight: SharedFight,
): SavedFight[] {
	return [
		{ id: createId(), name: toName(name), fight, createdAt: new Date() },
		...fights,
	];
}

/** Saves a fight in the place of another one, which is then the newest. */
export function replaceSavedFight(
	fights: SavedFight[],
	id: string,
	name: string,
	fight: SharedFight,
): SavedFight[] {
	return [
		{ id, name: toName(name), fight, createdAt: new Date() },
		...fights.filter((other) => other.id !== id),
	];
}

/** Gives a saved fight another name. A name with nothing in it leaves the fight as it was. */
export function renameSavedFight(
	fights: SavedFight[],
	id: string,
	name: string,
): SavedFight[] {
	const renamed = toName(name);
	if (!renamed) return fights;
	return fights.map((fight) =>
		fight.id === id ? { ...fight, name: renamed } : fight,
	);
}

/** Returns names such as "Intercessor Squad vs Boyz", or just the attacker if there's no defender yet. */
export function getFightName({ attacker, defender }: Battle): string {
	return [attacker, defender]
		.flatMap((unit) => (unit ? getUnitName(unit) : []))
		.join(" vs ");
}

/**
 * Returns the name of a saved fight once another one takes its place. A name that the player chose stays, and one that
 * says who fights whom becomes that of the new fight.
 * @param old What was saved, or null if it can't be opened anymore.
 */
export function getNameAfter(
	{ name }: SavedFight,
	old: Battle | null,
	fight: Battle,
): string {
	return old && toName(getFightName(old)) === name ? getFightName(fight) : name;
}

/** A name that the account takes: without spaces around it, and no longer than it allows. */
export function toName(name: string): string {
	return name.trim().slice(0, MAX_NAME_LENGTH).trim();
}

/** Reads the fights that the browser keeps, as JSON wrote them, and leaves out anything that isn't one. */
export function readSavedFights(text: string | null): SavedFight[] {
	let stored: unknown;
	try {
		stored = text ? JSON.parse(text) : [];
	} catch {
		return [];
	}
	if (!Array.isArray(stored)) return [];

	return stored.flatMap((item: unknown): SavedFight[] => {
		if (typeof item !== "object" || item === null) return [];
		const { id, name, fight, createdAt } = item as Record<string, unknown>;
		const date = new Date(
			typeof createdAt === "string" ? createdAt : Number.NaN,
		);
		const isFight =
			typeof id === "string" &&
			ID.test(id) &&
			typeof name === "string" &&
			name.trim() !== "" &&
			isSharedFight(fight) &&
			!Number.isNaN(date.getTime());
		return isFight ? [{ id, name: toName(name), fight, createdAt: date }] : [];
	});
}

/** The saved fight that's the same as the one described, if there's one. */
export function findSavedFight(
	fights: SavedFight[] | undefined,
	fight: SharedFight | null,
): SavedFight | undefined {
	if (!fight) return undefined;
	// The database can give the keys back in another order, so the fights are compared as values.
	return fights?.find((saved) => isSameFight(saved.fight, fight));
}

/**
 * The saved fight that the player has changed since it was last on show, if the one on show is still between the same
 * units.
 * @param lastId The id of the saved fight that was last on show.
 */
export function findChangedFight(
	fights: SavedFight[] | undefined,
	lastId: string | null,
	fight: SharedFight | null,
): SavedFight | undefined {
	if (!fight) return undefined;
	const last = fights?.find(({ id }) => id === lastId);
	const isSameUnit = (side: 0 | 1) =>
		last?.fight.u[side]?.[0] === fight.u[side]?.[0];
	return isSameUnit(0) && isSameUnit(1) ? last : undefined;
}

/**
 * Sorts the fights in the browser into those that the account still needs, newest first and as many as it has room
 * for, and those that the browser can forget, because the account has the same fight already. Fights that are left
 * over wait in the browser until there's room.
 */
export function planMove(
	waiting: SavedFight[],
	account: SavedFight[],
	room: number,
): { send: SavedFight[]; forget: SavedFight[] } {
	const send: SavedFight[] = [];
	const forget: SavedFight[] = [];
	const newest = [...waiting].sort(
		(a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
	);
	for (const fight of newest) {
		const isKnown =
			findSavedFight(account, fight.fight) || findSavedFight(send, fight.fight);
		if (isKnown) forget.push(fight);
		else send.push(fight);
	}
	return { send: send.slice(0, Math.max(room, 0)), forget };
}

function isSameFight(a: SharedFight, b: SharedFight): boolean {
	return isEqual(a as unknown as Json, b as unknown as Json);
}

/** A random id, also where the browser doesn't offer crypto.randomUUID(), which needs https. */
function createId(): string {
	if (typeof crypto.randomUUID === "function") return crypto.randomUUID();

	const bytes = crypto.getRandomValues(new Uint8Array(16));
	// Marks the id as version 4, of the RFC 4122 variant, like the ones that randomUUID() gives.
	bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
	bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
	const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
	return [
		hex.slice(0, 4),
		hex.slice(4, 6),
		hex.slice(6, 8),
		hex.slice(8, 10),
		hex.slice(10),
	]
		.map((part) => part.join(""))
		.join("-");
}
