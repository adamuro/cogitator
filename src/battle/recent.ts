import type { Detachment, Stratagem, Unit } from "@/catalogue/types";
import { isEqual } from "@/lib/patch";
import { getAttacks } from "./attackers";
import { isExample } from "./example";
import { fitBattle } from "./refresh";
import { findSavedFight, type SavedFight } from "./saved";
import {
	describeFight,
	isSharedFight,
	rebuildFight,
	type SharedFight,
	toJson,
} from "./share";
import { getSide, isNewUnit } from "./sides";
import type { Battle, BattleDetachment, BattleUnit, Side } from "./types";

/** A unit that the player used. */
export interface RecentUnit {
	/** Its datasheet, by its id, or its name if it's a custom one. Each is remembered once. */
	key: string;
	/**
	 * Its side of the fight that it was in, which can be made again with the rules of the day. The player gets the unit
	 * back as they had it, in the detachments of its army. The rest only helps to tell whether it's a saved one.
	 */
	fight: SharedFight;
	/** The id of the saved unit that was last on show on its side, which it can have been. */
	lastSaved?: string;
}

/** The units that the player used last on each side, newest first. */
export type RecentUnits = Record<Side, RecentUnit[]>;

export const NO_RECENT: RecentUnits = { attacker: [], defender: [] };

/** The ids of the saved units that were last on show on each side, or null where there was none. */
export type LastSaved = Record<Side, string | null>;

/** How many units of each side are remembered. */
const MAX_RECENT = 8;

/** A unit that isn't in a fight anymore, with the fight that it was in. */
export interface GoneUnit {
	side: Side;
	battle: Battle;
	lastSaved: string | null;
}

/** What it takes to describe a unit, or to make it again. */
type Rules = Readonly<{
	datasheets: ReadonlyMap<string, Unit>;
	stratagems: ReadonlyMap<string, Stratagem>;
	detachments: ReadonlyMap<string, Detachment>;
}>;

/**
 * The units that left a fight as it changed. Those that never had an opponent weren't in one, and the player didn't
 * choose those of the example. Of several attackers, the first one comes first.
 * @param lastSaved The saved units that were last on show before the change.
 */
export function listGone(
	before: Battle,
	after: Battle,
	lastSaved: LastSaved = { attacker: null, defender: null },
): GoneUnit[] {
	if (!before.attacker || !before.defender || isExample(before)) return [];
	return (["attacker", "defender"] as const).flatMap((side) => {
		const units = getFights(after, side).flatMap((fight) => fight[side] ?? []);
		return getFights(before, side)
			.filter((fight) => units.every((unit) => isNewUnit(unit, fight[side])))
			.map((battle) => ({ side, battle, lastSaved: lastSaved[side] }));
	});
}

/** The fight of each unit of a side. */
function getFights(battle: Battle, side: Side): Battle[] {
	return side === "attacker" ? getAttacks(battle) : [battle];
}

/** Puts units that left a fight before the other ones, as the rules of the day have them. */
export function remember(
	recent: RecentUnits,
	gone: GoneUnit[],
	{ datasheets, stratagems, detachments }: Rules,
): RecentUnits {
	const remembered = { ...recent };
	for (const { side, battle, lastSaved } of [...gone].reverse()) {
		const fitted = fitBattle(battle, datasheets, stratagems, detachments);
		const key = getKey(fitted[side]);
		if (!key) continue;
		const fight = describeFight(
			getSide(fitted, side),
			datasheets,
			stratagems,
			detachments,
		);
		remembered[side] = [
			{ key, fight, ...(lastSaved !== null && { lastSaved }) },
			...remembered[side].filter((other) => other.key !== key),
		].slice(0, MAX_RECENT);
	}
	return remembered;
}

/** Leaves out the units that are in a fight, on the side that they're on. */
export function leaveOutFighting(
	recent: RecentUnits,
	battle: Battle,
): RecentUnits {
	const leaveOut = (side: Side) => {
		const fighting = getFights(battle, side).map((fight) =>
			getKey(fight[side]),
		);
		return recent[side].filter(({ key }) => !fighting.includes(key));
	};
	return { attacker: leaveOut("attacker"), defender: leaveOut("defender") };
}

function getKey(unit: BattleUnit | null): string | undefined {
	const main = unit?.parts[0];
	return main?.custom ? main.name : main?.id;
}

/** A unit that the player can choose again. */
export interface RebuiltUnit {
	key: string;
	unit: BattleUnit;
	detachments: BattleDetachment[];
	/** The saved unit that it is, if it's one. */
	saved?: SavedFight;
}

/**
 * Makes units of a side again, without those whose datasheets are gone, and finds those that the player saved.
 * @param saved The saved units of that side, newest first.
 */
export function rebuildRecent(
	recent: RecentUnit[],
	side: Side,
	rules: Rules,
	saved: SavedFight[] = [],
): RebuiltUnit[] {
	return recent.flatMap((used) => {
		const battle = rebuild(used.fight, rules);
		const unit = battle?.[side];
		if (!unit) return [];
		return [
			{
				key: used.key,
				unit,
				detachments: battle.detachments[side],
				saved: findSaved(used, battle, side, saved, rules),
			},
		];
	});
}

/**
 * The saved unit that one was. It takes more than the same unit in the same detachments, since the player can have saved
 * it for the rest, such as a stratagem. So everything has to be the same, unless the saved unit was the last one on
 * show: the player has then only changed the rest since.
 */
function findSaved(
	{ fight, lastSaved }: RecentUnit,
	battle: Battle,
	side: Side,
	saved: SavedFight[],
	rules: Rules,
): SavedFight | undefined {
	const same = findSavedFight(saved, fight);
	if (same) return same;

	const last = saved.find(({ id }) => id === lastSaved);
	const rebuilt = last && rebuild(last.fight, rules);
	const isSame = (part: Side | "detachments") =>
		isEqual(toJson(rebuilt?.[part] ?? null), toJson(battle[part]));
	return isSame(side) && isSame("detachments") ? last : undefined;
}

/** Makes one side of a fight again, or nothing if one of its datasheets is gone. */
function rebuild(
	fight: SharedFight,
	{ datasheets, stratagems, detachments }: Rules,
): Battle | null {
	try {
		return fitBattle(
			rebuildFight(fight, datasheets, stratagems, detachments),
			datasheets,
			stratagems,
			detachments,
		);
	} catch {
		return null;
	}
}

/** Reads the units that the browser remembers, and leaves out anything that isn't one. */
export function parseRecent(stored: unknown): RecentUnits {
	const sides =
		typeof stored === "object" && stored !== null
			? (stored as Partial<Record<Side, unknown>>)
			: {};
	const parse = (units: unknown): RecentUnit[] =>
		Array.isArray(units) ? units.filter(isRecentUnit) : [];
	return { attacker: parse(sides.attacker), defender: parse(sides.defender) };
}

function isRecentUnit(value: unknown): value is RecentUnit {
	return (
		typeof value === "object" &&
		value !== null &&
		"key" in value &&
		typeof value.key === "string" &&
		"fight" in value &&
		isSharedFight(value.fight) &&
		(!("lastSaved" in value) || typeof value.lastSaved === "string")
	);
}
