/**
 * An army list as a list builder exports it, before its names are looked up in the catalogue. The readers of every
 * format turn their lists into this, and only looking the names up tells what they are.
 */
export interface ReadList {
	/** The name that the player gave the list. */
	name?: string;
	/**
	 * What the list says about the army, which names it and its detachments among other things, such as "Space Marines",
	 * "Imperium - Adeptus Astartes" or "Gladius Task Force (2 Detachment Points)".
	 */
	about: string[];
	units: ReadUnit[];
}

/** A unit of a list, which can be a single character. */
export interface ReadUnit {
	name: string;
	/** What it costs, if the list says so. */
	points?: number;
	/** How many models it has, if the list says so with its name, as in "10x Chaos Terminators". */
	size?: number;
	/** Its models, their weapons and wargear, and the other choices that the list names for it. */
	items: ReadItem[];
	/** The name of its enhancement, where the list says which of its choices that is. */
	enhancement?: string;
	/**
	 * Names that the list gives it that are mostly abilities, but can be its enhancement. Those that aren't are left out
	 * without a word.
	 */
	abilities?: string[];
	/** The units of a list that are attached to each other share a group. */
	group?: number;
}

/** Models of a unit, or a weapon, wargear or another choice that it has. */
export interface ReadItem {
	name: string;
	/** How many there are in the whole unit. */
	count: number;
	/** What the models have, if these are models. */
	items?: ReadItem[];
	/** Another name that it goes by, such as the name of a weapon's profile, which can differ from the choice. */
	alias?: string;
}
