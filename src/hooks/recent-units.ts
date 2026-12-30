import { useEffect, useMemo, useRef } from "react";
import {
	type GoneUnit,
	type LastSaved,
	leaveOutFighting,
	listGone,
	NO_RECENT,
	parseRecent,
	type RebuiltUnit,
	type RecentUnit,
	type RecentUnits,
	rebuildRecent,
	remember,
} from "@/battle/recent";
import type { Battle, Side } from "@/battle/types";
import { RECENT_KEY } from "@/lib/storage";
import { useCatalogue } from "./catalogue";
import { useSavedFights } from "./saved-fights";
import { useStoredState } from "./stored-state";

/**
 * The units that the player used last on each side, apart from those in the fight, newest first. A unit is remembered
 * once it leaves the fight, as the player had it then.
 * @param battle The player's fight, or null until it has been read.
 * @param lastSaved The saved units that were last on show, which tell later whether it was one of them.
 */
export function useRecentUnits(
	battle: Battle | null,
	lastSaved: LastSaved,
): RecentUnits {
	const { datasheets, stratagems, detachments } = useCatalogue();
	const [stored, store] = useStoredState<unknown>(RECENT_KEY, NO_RECENT);
	const recent = useMemo(() => parseRecent(stored), [stored]);
	const before = useRef({ battle, lastSaved });
	/** Those that aren't remembered yet, since describing them takes the catalogue. */
	const gone = useRef<GoneUnit[]>([]);

	useEffect(() => {
		const old = before.current;
		if (battle && old.battle && battle !== old.battle) {
			gone.current.unshift(...listGone(old.battle, battle, old.lastSaved));
		}
		before.current = { battle, lastSaved };
		if (gone.current.length === 0 || !stored || datasheets.size === 0) return;
		const rules = { datasheets, stratagems, detachments };
		store(remember(recent, gone.current, rules));
		gone.current = [];
	});

	return useMemo(
		() => (battle ? leaveOutFighting(recent, battle) : recent),
		[recent, battle],
	);
}

/**
 * Units of a side that were remembered, as the player can choose them again, with the saved units that some of them
 * are. There are none without the catalogue.
 */
export function useRebuiltUnits(
	recent: RecentUnit[],
	side: Side,
): RebuiltUnit[] {
	const { datasheets, stratagems, detachments } = useCatalogue();
	const { fights: saved } = useSavedFights(side);
	return useMemo(() => {
		if (datasheets.size === 0) return [];
		const rules = { datasheets, stratagems, detachments };
		return rebuildRecent(recent, side, rules, saved);
	}, [recent, side, saved, datasheets, stratagems, detachments]);
}
