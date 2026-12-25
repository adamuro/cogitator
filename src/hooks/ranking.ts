import { useEffect, useMemo, useState } from "react";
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

/**
 * How many groups of ranked units are remembered, so that the player can go back to them without waiting. An army and its
 * saved attackers are a group each.
 */
const MAX_KNOWN = 12;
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

/** The groups that were ranked, by what they're about, the last one at the end. */
const known = new Map<string, RankedArmy>();

/** Units that are ranked, and remembered, together. */
interface Group {
	/** What they're about, which tells groups that were ready apart. */
	key: string;
	requests: RankingRequest[];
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
	const latest = useMemo(() => {
		if (!battle) return { key: "", groups: [] };
		// Of the attacker, whose place the units take, only the rules of its army matter.
		const about = JSON.stringify({
			...battle,
			attacker: battle.attacker?.switched,
		});
		const fights = saved.map(({ saved: { id, fight } }) => [id, fight]);
		const groups: Group[] = [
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
		return { key: groups.map(({ key }) => key).join(" "), groups };
	}, [battle, source, candidates, saved]);
	// The account gives the same saved attackers as new objects each time, which mustn't start the ranking all over.
	const [shown, setShown] = useState(latest);
	if (shown.key !== latest.key) setShown(latest);
	const { key, groups } = shown;
	const [state, setState] = useState({ key: "", done: 0, isFailed: false });

	useEffect(() => {
		const missing = getMissing(groups);
		const requests = missing.flatMap((group) => group.requests);
		if (requests.length === 0) return;
		return rankAll(
			requests,
			(responses) => {
				const isReady = responses.size === requests.length;
				const isFailed =
					isReady &&
					missing.length === groups.length &&
					[...responses.values()].every((response) => response.isFailed);
				if (isReady && !isFailed) {
					for (const group of groups) {
						remember(
							group.key,
							known.get(group.key) ?? sumUp(group, responses),
						);
					}
				}
				setState({ key, done: responses.size, isFailed });
			},
			() => setState({ key, done: 0, isFailed: true }),
		);
	}, [key, groups]);

	const { done, isFailed } =
		state.key === key ? state : { done: 0, isFailed: false };
	const missing = getMissing(groups);
	return {
		ranked: battle && missing.length === 0 ? join(groups) : null,
		total: missing.reduce((sum, { requests }) => sum + requests.length, 0),
		done,
		isFailed,
	};
}

/** The groups that have to be ranked. */
function getMissing(groups: Group[]): Group[] {
	return groups.filter(({ key }) => !known.has(key));
}

/** Remembers a group as the last one, and forgets the first one if there are too many. */
function remember(key: string, ranked: RankedArmy) {
	known.delete(key);
	known.set(key, ranked);
	const [oldest] = known.keys();
	if (known.size > MAX_KNOWN && oldest !== undefined) known.delete(oldest);
}

/** What the workers found out about the units of a group. */
function sumUp(
	{ requests }: Group,
	responses: ReadonlyMap<RankingRequest, RankingResponse>,
): RankedArmy {
	const own = requests.flatMap((request) => responses.get(request) ?? []);
	return {
		rankings: own.flatMap(({ rankings }) => rankings),
		harmless: own.filter(
			({ rankings, isFailed }) =>
				!isFailed && rankings.every(({ damage }) => damage === 0),
		).length,
		failed: own.filter(({ isFailed }) => isFailed).length,
	};
}

/** Puts the units of groups that are known in one list. */
function join(groups: Group[]): RankedArmy {
	const ranked = groups.flatMap(({ key }) => known.get(key) ?? []);
	return {
		rankings: sortRankings(ranked.flatMap(({ rankings }) => rankings)),
		harmless: ranked.reduce((sum, { harmless }) => sum + harmless, 0),
		failed: ranked.reduce((sum, { failed }) => sum + failed, 0),
	};
}

/**
 * Shares the units between workers, each of which gets another one as soon as it's done with the last.
 * @param onProgress Called with all responses so far, each time that there's a new one.
 * @param onError Called if the workers themselves fail. Failures of the fights come as responses.
 * @returns A function that stops them.
 */
function rankAll(
	requests: RankingRequest[],
	onProgress: (responses: Map<RankingRequest, RankingResponse>) => void,
	onError: () => void,
): () => void {
	const waiting = requests.values();
	const responses = new Map<RankingRequest, RankingResponse>();
	const workers: Worker[] = [];
	const stop = () => {
		for (const worker of workers) worker.terminate();
	};

	for (let count = getWorkerCount(requests.length); count > 0; count--) {
		const worker = new Worker(
			new URL("../battle/ranking-worker.ts", import.meta.url),
		);
		let current: RankingRequest | undefined;
		const rankNext = () => {
			current = waiting.next().value;
			if (current) worker.postMessage(current);
			else worker.terminate();
		};
		worker.onmessage = ({ data }: MessageEvent<RankingResponse>) => {
			if (current) responses.set(current, data);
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
