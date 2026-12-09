import type { Stratagem, Unit } from "@/catalogue/types";
import { diff, type Json, patch } from "@/lib/patch";
import { NO_SITUATION } from "./simulation";
import type { Battle, BattleStratagem, BattleUnit } from "./types";
import { attachUnit } from "./unit";

/**
 * A fight as a link carries it: the datasheets and stratagems that it uses, and what the player changed
 * about them. The rest comes from the catalogue, so that the link stays short.
 */
export interface SharedFight {
	/** The version of this format. */
	v: 1;
	/** The datasheets of each side, in the order of their parts, without the custom ones. */
	u: [string[] | null, string[] | null];
	/** The stratagem that each side uses. */
	g: [string | null, string | null];
	/** What's different from the fight that the datasheets and stratagems make on their own. */
	x?: Json;
}

/** Turns a fight into the code of a link, which openFight() turns back into it. */
export async function shareFight(
	battle: Battle,
	datasheets: ReadonlyMap<string, Unit>,
	stratagems: ReadonlyMap<string, Stratagem>,
): Promise<string> {
	return encode(JSON.stringify(describeFight(battle, datasheets, stratagems)));
}

/** Opens the fight of a link with the current rules. Throws if the link is broken. */
export async function openFight(
	code: string,
	datasheets: ReadonlyMap<string, Unit>,
	stratagems: ReadonlyMap<string, Stratagem>,
): Promise<Battle> {
	const shared: unknown = JSON.parse(await decode(code));
	if (!isSharedFight(shared)) throw new Error("The link has no fight.");

	return rebuildFight(shared, datasheets, stratagems);
}

/** Describes a fight by what's needed to make it again: see SharedFight. */
export function describeFight(
	battle: Battle,
	datasheets: ReadonlyMap<string, Unit>,
	stratagems: ReadonlyMap<string, Stratagem>,
): SharedFight {
	const getIds = (unit: BattleUnit | null) =>
		unit?.parts
			.filter(({ id, custom }) => !custom && datasheets.has(id))
			.map(({ id }) => id) ?? null;
	const shared: SharedFight = {
		v: 1,
		u: [getIds(battle.attacker), getIds(battle.defender)],
		g: [
			battle.stratagems.attacker?.id ?? null,
			battle.stratagems.defender?.id ?? null,
		],
	};
	const base = createFight(shared, datasheets, stratagems);
	const changes = diff(toJson(base), toJson(battle));
	return changes === undefined ? shared : { ...shared, x: changes };
}

/** Makes a described fight again, with the current rules. Throws if a datasheet is missing. */
export function rebuildFight(
	shared: SharedFight,
	datasheets: ReadonlyMap<string, Unit>,
	stratagems: ReadonlyMap<string, Stratagem>,
): Battle {
	const base = toJson(createFight(shared, datasheets, stratagems));
	// The changes have the same shape as the fight, which the app checks again when it shows it.
	return (shared.x === undefined
		? base
		: patch(base, shared.x)) as unknown as Battle;
}

/** A unit without any datasheets, which they're attached to one by one. */
const NO_UNIT: BattleUnit = {
	parts: [],
	models: [],
	weapons: [],
	abilities: [],
};

/** The fight that the datasheets and stratagems of a link make, before the player changed anything. */
function createFight(
	{
		u: [attacker, defender],
		g: [attackerStratagem, defenderStratagem],
	}: SharedFight,
	datasheets: ReadonlyMap<string, Unit>,
	stratagems: ReadonlyMap<string, Stratagem>,
): Battle {
	const createUnit = (ids: string[] | null) => {
		if (!ids) return null;
		const units = ids.map((id) => {
			const datasheet = datasheets.get(id);
			if (!datasheet) throw new Error(`There's no datasheet ${id}.`);
			return datasheet;
		});
		// Units are usually chosen from the army of their datasheet, rather than as allies.
		return units.reduce(attachUnit, { ...NO_UNIT, army: units[0]?.faction });
	};
	const getStratagem = (id: string | null): BattleStratagem | null => {
		const stratagem = id ? stratagems.get(id) : undefined;
		return stratagem ? { ...stratagem, version: 0 } : null;
	};
	return {
		attacker: createUnit(attacker),
		defender: createUnit(defender),
		attackType: "ranged",
		situation: NO_SITUATION,
		stratagems: {
			attacker: getStratagem(attackerStratagem),
			defender: getStratagem(defenderStratagem),
		},
	};
}

/** Leaves out what JSON can't hold, like keys that are undefined, so that the values compare as JSON. */
function toJson(value: unknown): Json {
	return JSON.parse(JSON.stringify(value));
}

/** Whether a value describes a fight, as far as the format goes: the datasheets in it may be gone. */
export function isSharedFight(value: unknown): value is SharedFight {
	const isPair = (pair: unknown, isValue: (item: unknown) => boolean) =>
		Array.isArray(pair) &&
		pair.length === 2 &&
		pair.every((item) => item === null || isValue(item));
	const isIds = (ids: unknown) =>
		Array.isArray(ids) && ids.every((id) => typeof id === "string");
	return (
		typeof value === "object" &&
		value !== null &&
		"v" in value &&
		value.v === 1 &&
		"u" in value &&
		isPair(value.u, isIds) &&
		"g" in value &&
		isPair(value.g, (id) => typeof id === "string")
	);
}

/** Compresses the text into letters, digits, "-" and "_", which links can hold as they are. */
async function encode(text: string): Promise<string> {
	const stream = new Blob([text])
		.stream()
		.pipeThrough(new CompressionStream("deflate-raw"));
	const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
	return btoa(String.fromCharCode(...bytes))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replace(/=+$/, "");
}

async function decode(code: string): Promise<string> {
	const binary = atob(code.replaceAll("-", "+").replaceAll("_", "/"));
	const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
	const stream = new Blob([bytes])
		.stream()
		.pipeThrough(new DecompressionStream("deflate-raw"));
	return new Response(stream).text();
}
