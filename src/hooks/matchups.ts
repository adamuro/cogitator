import { useMemo } from "react";
import type {
	MatchupsRequest,
	MatchupsResponse,
} from "@/battle/matchups-worker";
import type { ListCandidate } from "@/battle/ranking";
import type { Battle } from "@/battle/types";
import { type Group, type Known, useWork } from "./work";

const known: Known<MatchupsResponse> = new Map();

const startWorker = () =>
	new Worker(new URL("../battle/matchups-worker.ts", import.meta.url));

/**
 * Tries the units of a list against each unit of another one, in the background.
 * @param about What the battles are about, such as the ids of the lists, which tells those that were ready apart.
 * @param battles One for each target, which only change with what they're about, as do the candidates.
 */
export function useMatchups(
	about: string,
	battles: Battle[],
	candidates: ListCandidate[],
) {
	const groups = useMemo(
		(): Group<MatchupsRequest>[] =>
			battles.length > 0 && candidates.length > 0
				? [
						{
							key: about,
							requests: battles.map((battle) => ({ battle, candidates })),
						},
					]
				: [],
		[about, battles, candidates],
	);
	const { responses, ...state } = useWork(groups, known, startWorker);
	/** What the units do to each target, in the order of the battles. Null until all of them are tried. */
	return { ...state, targets: responses?.flat() ?? null };
}
