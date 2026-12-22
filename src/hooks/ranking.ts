import { useEffect, useMemo, useState } from "react";
import { type Ranking, sortRankings } from "@/battle/ranking";
import type {
	RankedCandidate,
	RankingRequest,
	RankingResponse,
} from "@/battle/ranking-worker";
import type { Battle } from "@/battle/types";

/** How many rankings are remembered, so that the player can go back to them without waiting. */
const MAX_KNOWN = 6;
/** More than this would take more memory than the time that they save is worth. */
const MAX_WORKERS = 6;

/** The units of an army or of a list, ranked. */
export interface RankedArmy {
	/** The units that can hurt the target, on their own and with characters, the best first. */
	rankings: Ranking[];
	/** How many units can't hurt it. */
	harmless: number;
	/** How many units couldn't be simulated. */
	failed: number;
}

/** What there is to show if there's nothing to rank. */
const NOTHING: RankedArmy = { rankings: [], harmless: 0, failed: 0 };

/** The rankings that were ready last, by what they're about. */
const known = new Map<string, RankedArmy>();

interface RankingState {
	/** Null until every unit is ranked, so that none of them move while the player reads. */
	ranked: RankedArmy | null;
	/** How many units there are to rank, and how many of them are ranked already. */
	total: number;
	done: number;
	/** Set if nothing could be ranked. */
	isFailed: boolean;
}

/**
 * Ranks units, such as those of an army, as the attackers of a battle, in the background.
 * @param battle Null while there's nothing to rank.
 * @param source What the units are of, such as the name of an army, which tells rankings that were ready apart.
 * @param candidates The units to rank, which only change with the source.
 */
export function useRanking(
	battle: Battle | null,
	source: string,
	candidates: RankedCandidate[],
): RankingState {
	// Those with the most characters take the longest, so they go first, while there are others to do next to them.
	const sorted = useMemo(
		() =>
			[...candidates].sort(
				(a, b) => b.candidate.characters.length - a.candidate.characters.length,
			),
		[candidates],
	);
	// Of the attacker, whose place the units take, only the rules of its army matter.
	const key = useMemo(
		() =>
			JSON.stringify([
				source,
				{ ...battle, attacker: battle?.attacker?.switched },
			]),
		[source, battle],
	);
	const [state, setState] = useState({ key: "", done: 0, isFailed: false });

	useEffect(() => {
		if (!battle || known.has(key) || sorted.length === 0) return;
		return rankAll(
			sorted.map((candidate): RankingRequest => ({ ...candidate, battle })),
			(responses) => {
				const total = sorted.length;
				const isReady = responses.length === total;
				const failed = responses.filter(({ isFailed }) => isFailed).length;
				if (isReady && failed < total) {
					const harmless = responses.filter(
						({ rankings, isFailed }) =>
							!isFailed && rankings.every(({ damage }) => damage === 0),
					).length;
					const rankings = responses.flatMap((response) => response.rankings);
					remember(key, { rankings: sortRankings(rankings), harmless, failed });
				}
				setState({
					key,
					done: responses.length,
					isFailed: isReady && failed === total,
				});
			},
			() => setState({ key, done: 0, isFailed: true }),
		);
	}, [battle, sorted, key]);

	const { done, isFailed } =
		state.key === key ? state : { done: 0, isFailed: false };
	return {
		ranked: known.get(key) ?? (battle && sorted.length === 0 ? NOTHING : null),
		total: sorted.length,
		done,
		isFailed,
	};
}

function remember(key: string, ranked: RankedArmy) {
	known.set(key, ranked);
	const [oldest] = known.keys();
	if (known.size > MAX_KNOWN && oldest !== undefined) known.delete(oldest);
}

/**
 * Shares the units between workers, each of which gets another one as soon as it's done with the last.
 * @param onProgress Called with all responses so far, each time that there's a new one.
 * @param onError Called if the workers themselves fail. Failures of the fights come as responses.
 * @returns A function that stops them.
 */
function rankAll(
	requests: RankingRequest[],
	onProgress: (responses: RankingResponse[]) => void,
	onError: () => void,
): () => void {
	const waiting = requests.values();
	const responses: RankingResponse[] = [];
	const workers: Worker[] = [];
	const stop = () => {
		for (const worker of workers) worker.terminate();
	};

	for (let count = getWorkerCount(requests.length); count > 0; count--) {
		const worker = new Worker(
			new URL("../battle/ranking-worker.ts", import.meta.url),
		);
		const rankNext = () => {
			const { value } = waiting.next();
			if (value) worker.postMessage(value satisfies RankingRequest);
			else worker.terminate();
		};
		worker.onmessage = ({ data }: MessageEvent<RankingResponse>) => {
			responses.push(data);
			rankNext();
			onProgress(responses);
		};
		worker.onerror = (event) => {
			event.preventDefault();
			stop();
			onError();
		};
		workers.push(worker);
		rankNext();
	}
	return stop;
}

/** Leaves a processor to the page itself, if there are several. */
function getWorkerCount(units: number): number {
	const free = (navigator.hardwareConcurrency || 2) - 1;
	return Math.min(units, MAX_WORKERS, Math.max(1, free));
}
