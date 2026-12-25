import { useMemo } from "react";
import {
	getSavedAttacks,
	type Ranking,
	type SavedAttack,
	sortRankings,
} from "@/battle/ranking";
import type {
	RankedCandidate,
	RankingRequest,
	RankingResponse,
} from "@/battle/ranking-worker";
import type { Battle } from "@/battle/types";
import { useDatasheets, useDetachmentsById, useStratagems } from "./catalogue";
import { useSavedFights } from "./saved-fights";
import { type Group, type Known, useWork } from "./work";

/** The units of an army or of a list, ranked. */
export interface RankedArmy {
	/** The units that can hurt the target, on their own and with characters, the best first. */
	rankings: Ranking[];
	/** How many units can't hurt it. */
	harmless: number;
	/** How many units couldn't be simulated. */
	failed: number;
}

interface RankingState {
	/** Null until every unit is ranked, so that none of them move while the player reads. */
	ranked: RankedArmy | null;
	/** How many units there are to rank, and how many of them are ranked already. */
	total: number;
	done: number;
	/** Set if nothing could be ranked. */
	isFailed: boolean;
}

/** An army and its saved attackers are a group each. */
const known: Known<RankingResponse> = new Map();

const startWorker = () =>
	new Worker(new URL("../battle/ranking-worker.ts", import.meta.url));

const NO_ATTACKS: SavedAttack[] = [];

/**
 * The saved attackers of an army, with their attacks on the defender of the battle that the army is ranked in.
 * @param battle Null while there's nothing to rank.
 * @param army Undefined if it isn't an army that's ranked.
 */
export function useSavedAttacks(
	battle: Battle | null,
	army: string | undefined,
): SavedAttack[] {
	const { fights } = useSavedFights("attacker");
	const datasheets = useDatasheets();
	const stratagems = useStratagems();
	const detachments = useDetachmentsById();
	return useMemo(
		() =>
			battle && army && fights
				? getSavedAttacks(
						fights,
						battle,
						army,
						datasheets,
						stratagems,
						detachments,
					)
				: NO_ATTACKS,
		[battle, army, fights, datasheets, stratagems, detachments],
	);
}

/**
 * Ranks units, such as those of an army, as the attackers of a battle, in the background, and saved attackers with them.
 * @param battle Null while there's nothing to rank.
 * @param source What the units are of, such as the name of an army, which tells rankings that were ready apart.
 * @param candidates The units to rank, which only change with the source.
 */
export function useRanking(
	battle: Battle | null,
	source: string,
	candidates: RankedCandidate[],
	saved: SavedAttack[],
): RankingState {
	const groups = useMemo((): Group<RankingRequest>[] => {
		if (!battle) return [];
		// Of the attacker, whose place the units take, only the rules of its army matter.
		const about = JSON.stringify({
			...battle,
			attacker: battle.attacker?.switched,
		});
		const fights = saved.map(({ saved: { id, fight } }) => [id, fight]);
		return [
			{
				key: `${source} ${about}`,
				// Those with the most characters take the longest, so they go first, while there are others to do next to them.
				requests: [...candidates]
					.sort(
						(a, b) =>
							b.candidate.characters.length - a.candidate.characters.length,
					)
					.map((candidate) => ({ ...candidate, battle })),
			},
			{
				key: `${JSON.stringify(fights)} ${about}`,
				requests: saved.map(({ saved: { id }, attack }) => ({
					saved: id,
					battle: attack,
				})),
			},
		].filter(({ requests }) => requests.length > 0);
	}, [battle, source, candidates, saved]);
	const { responses, ...state } = useWork(groups, known, startWorker);
	return {
		...state,
		ranked: battle && responses && sumUp(responses.flat()),
	};
}

/** What the workers found out about the units. */
function sumUp(responses: RankingResponse[]): RankedArmy {
	return {
		rankings: sortRankings(responses.flatMap(({ rankings }) => rankings)),
		harmless: responses.filter(
			({ rankings, isFailed }) =>
				!isFailed && rankings.every(({ damage }) => damage === 0),
		).length,
		failed: responses.filter(({ isFailed }) => isFailed).length,
	};
}
