import type { Detachment, Stratagem, Unit } from "@/catalogue/types";
import { diff, type Json, patch } from "@/lib/patch";
import { MAX_ATTACKERS } from "./attackers";
import { getEnhancementOptions, setEnhancement } from "./enhancements";
import { getSide } from "./sides";
import { NO_SITUATION } from "./simulation";
import type {
	Battle,
	BattleDetachment,
	BattleStratagem,
	BattleUnit,
} from "./types";
import { attachUnit } from "./unit";

/**
 * A fight as a link carries it: the datasheets, stratagems, detachments and enhancements that it uses, and what the
 * player changed about them. The rest comes from the catalogue, so that the link stays short.
 */
export interface SharedFight {
	/** The version of this format. */
	v: 1;
	/** The datasheets of each side, in the order of their parts, without the custom ones. */
	u: [string[] | null, string[] | null];
	/** The stratagem that each side uses. */
	g: [string | null, string | null];
	/** The detachments of each side's army, if either has any. */
	d?: [string[], string[]];
	/** The enhancement of each side's unit, if either has one. */
	e?: [string | null, string | null];
	/** What's different from the fight that all of these make on their own. */
	x?: Json;
	/** The attackers after the first one, if there are any, each as a fight with just that side. */
	a?: Omit<SharedFight, "a">[];
}

/** Turns a fight into the code of a link, which openFight() turns back into it. */
export async function shareFight(
	battle: Battle,
	datasheets: ReadonlyMap<string, Unit>,
	stratagems: ReadonlyMap<string, Stratagem>,
	detachments: ReadonlyMap<string, Detachment> = new Map(),
): Promise<string> {
	return encodeFight(
		describeFight(battle, datasheets, stratagems, detachments),
	);
}

/** Turns a fight that's described already into the code of a link. */
export function encodeFight(fight: SharedFight): Promise<string> {
	return encode(JSON.stringify(fight));
}

/** What the address of a link to a fight starts with. */
export const FIGHT_PATH = "/fight/";

/** The address of a link to a fight, from the code of the fight. */
export function getFightPath(code: string): string {
	return `${FIGHT_PATH}${code}`;
}

/** The code of the fight in the address of a link to it, or undefined for any other address. */
export function readFightPath(pathname: string): string | undefined {
	const [, code] = /^\/fight\/([^/]+)$/.exec(pathname) ?? [];
	return code;
}

/** What the address of the first page ends with if it opens a fight. */
export const FIGHT_HASH = "#fight=";

/**
 * The address of the first page that opens a fight, from the code of the fight. It has no preview, unlike the links that
 * players share, so the server doesn't have to play out each of the many fights that a page can link to.
 */
export function getFightAddress(code: string): string {
	return `/${FIGHT_HASH}${code}`;
}

/** The code of the fight at the end of an address, or undefined if there's none. */
export function readFightHash(hash: string): string | undefined {
	return hash.startsWith(FIGHT_HASH)
		? hash.slice(FIGHT_HASH.length) || undefined
		: undefined;
}

/** Opens the fight of a link with the current rules. Throws if the link is broken. */
export async function openFight(
	code: string,
	datasheets: ReadonlyMap<string, Unit>,
	stratagems: ReadonlyMap<string, Stratagem>,
	detachments: ReadonlyMap<string, Detachment> = new Map(),
): Promise<Battle> {
	const shared: unknown = JSON.parse(await decode(code));
	if (!isSharedFight(shared)) throw new Error("The link has no fight.");

	return rebuildFight(shared, datasheets, stratagems, detachments);
}

/** Describes a fight by what's needed to make it again: see SharedFight. */
export function describeFight(
	{ others = [], ...battle }: Battle,
	datasheets: ReadonlyMap<string, Unit>,
	stratagems: ReadonlyMap<string, Stratagem>,
	detachments: ReadonlyMap<string, Detachment> = new Map(),
): SharedFight {
	const getIds = (unit: BattleUnit | null) =>
		unit?.parts
			.filter(({ id, custom }) => !custom && datasheets.has(id))
			.map(({ id }) => id) ?? null;
	// Fights saved before armies had detachments have none.
	const organised: Partial<Battle["detachments"]> = battle.detachments ?? {};
	const getDetachmentIds = (chosen: BattleDetachment[] = []) =>
		chosen.filter(({ id }) => detachments.has(id)).map(({ id }) => id);
	const detachmentIds: [string[], string[]] = [
		getDetachmentIds(organised.attacker),
		getDetachmentIds(organised.defender),
	];
	const enhancementIds: [string | null, string | null] = [
		battle.attacker?.enhancement?.id ?? null,
		battle.defender?.enhancement?.id ?? null,
	];
	const shared: SharedFight = {
		v: 1,
		u: [getIds(battle.attacker), getIds(battle.defender)],
		g: [
			battle.stratagems.attacker?.id ?? null,
			battle.stratagems.defender?.id ?? null,
		],
		// Left out without any, so that fights from before they could have them are described the same.
		...(detachmentIds.some((ids) => ids.length > 0) && { d: detachmentIds }),
		...(enhancementIds.some((id) => id !== null) && { e: enhancementIds }),
	};
	const base = createFight(shared, datasheets, stratagems, detachments);
	const changes = diff(toJson(base), toJson(battle));
	return {
		...shared,
		...(changes !== undefined && { x: changes }),
		...(others.length > 0 && {
			a: others.map((other) =>
				describeFight(other, datasheets, stratagems, detachments),
			),
		}),
	};
}

/** Makes a described fight again, with the current rules. Throws if a datasheet is missing. */
export function rebuildFight(
	shared: SharedFight,
	datasheets: ReadonlyMap<string, Unit>,
	stratagems: ReadonlyMap<string, Stratagem>,
	detachments: ReadonlyMap<string, Detachment> = new Map(),
): Battle {
	const base = toJson(createFight(shared, datasheets, stratagems, detachments));
	// The changes have the same shape as the fight, which the app checks again when it shows it.
	const { others: _, ...battle } = (shared.x === undefined
		? base
		: patch(base, shared.x)) as unknown as Battle;
	const others = shared.a?.map((other) =>
		getSide(
			rebuildFight(other, datasheets, stratagems, detachments),
			"attacker",
		),
	);
	return others ? { ...battle, others } : battle;
}

/** A unit without any datasheets, which they're attached to one by one. */
const NO_UNIT: BattleUnit = {
	parts: [],
	models: [],
	weapons: [],
	abilities: [],
};

/** The fight that the ids in a link make, before the player changed anything. */
function createFight(
	{
		u: [attacker, defender],
		g: [attackerStratagem, defenderStratagem],
		d: [attackerDetachments, defenderDetachments] = [[], []],
		e: [attackerEnhancement, defenderEnhancement] = [null, null],
	}: SharedFight,
	datasheets: ReadonlyMap<string, Unit>,
	stratagems: ReadonlyMap<string, Stratagem>,
	detachments: ReadonlyMap<string, Detachment>,
): Battle {
	const createUnit = (
		ids: string[] | null,
		organised: BattleDetachment[],
		enhancementId: string | null,
	) => {
		if (!ids) return null;
		const units = ids.map((id) => {
			const datasheet = datasheets.get(id);
			if (!datasheet) throw new Error(`There's no datasheet ${id}.`);
			return datasheet;
		});
		// Units are usually chosen from the army of their datasheet, rather than as allies.
		const unit = units.reduce(attachUnit, {
			...NO_UNIT,
			army: units[0]?.faction,
		});
		// If several of its characters can have the enhancement, it's the first one's unless the player changed that.
		const option = getEnhancementOptions(unit, organised).find(
			({ enhancement }) => enhancement.id === enhancementId,
		);
		return option ? setEnhancement(unit, option) : unit;
	};
	const getStratagem = (id: string | null): BattleStratagem | null => {
		const stratagem = id ? stratagems.get(id) : undefined;
		return stratagem ? { ...stratagem, version: 0 } : null;
	};
	const getDetachments = (ids: string[]): BattleDetachment[] =>
		ids.flatMap((id) => detachments.get(id) ?? []);
	const organised = {
		attacker: getDetachments(attackerDetachments),
		defender: getDetachments(defenderDetachments),
	};
	return {
		attacker: createUnit(attacker, organised.attacker, attackerEnhancement),
		defender: createUnit(defender, organised.defender, defenderEnhancement),
		attackType: "ranged",
		situation: NO_SITUATION,
		stratagems: {
			attacker: getStratagem(attackerStratagem),
			defender: getStratagem(defenderStratagem),
		},
		detachments: organised,
	};
}

/** Leaves out what JSON can't hold, like keys that are undefined, so that the values compare as JSON. */
export function toJson(value: unknown): Json {
	return JSON.parse(JSON.stringify(value));
}

/** Whether a value describes a fight, as far as the format goes: the datasheets in it may be gone. */
export function isSharedFight(value: unknown): value is SharedFight {
	if (!isOneFight(value)) return false;
	if (!("a" in value)) return true;
	return (
		Array.isArray(value.a) &&
		value.a.length < MAX_ATTACKERS &&
		value.a.every((other) => isOneFight(other) && !("a" in other) && other.u[0])
	);
}

/** Whether a value describes a fight with one attacker, without a look at what it says about others. */
function isOneFight(value: unknown): value is SharedFight {
	const isPair = (pair: unknown, isValue: (item: unknown) => boolean) =>
		Array.isArray(pair) &&
		pair.length === 2 &&
		pair.every((item) => item === null || isValue(item));
	const isId = (id: unknown) => typeof id === "string";
	const isIds = (ids: unknown) => Array.isArray(ids) && ids.every(isId);
	return (
		typeof value === "object" &&
		value !== null &&
		"v" in value &&
		value.v === 1 &&
		"u" in value &&
		isPair(value.u, isIds) &&
		"g" in value &&
		isPair(value.g, isId) &&
		(!("d" in value) ||
			(isPair(value.d, isIds) &&
				(value.d as unknown[]).every((ids) => ids !== null))) &&
		(!("e" in value) || isPair(value.e, isId))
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
