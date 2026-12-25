import {
	type Candidate,
	type ListCandidate,
	type Ranking,
	rankCandidate,
	rankListCandidate,
	rankSavedAttack,
} from "./ranking";
import type { Battle, BattleUnit } from "./types";

/** A unit to rank: one of an army, which gets its best weapons, or one of a list, which keeps those of the list. */
export type RankedCandidate =
	| { candidate: Candidate; army: string }
	| { candidate: ListCandidate };

/** A unit to rank as the attacker of a battle, or the attack of a saved one, with its id. */
export type RankingRequest = { battle: Battle } & (
	| RankedCandidate
	| { saved: string }
);

export interface RankingResponse {
	/** The unit on its own and with its best characters, as far as they can attack the defender. */
	rankings: Ranking[];
	/** Set if its fights couldn't be simulated. */
	isFailed?: boolean;
}

/** The characters with their best weapons. They stay the same, since a worker only ranks an army for one battle. */
const loadouts = new Map<string, BattleUnit>();

addEventListener("message", ({ data }: MessageEvent<RankingRequest>) => {
	postMessage(rank(data));
});

function rank(request: RankingRequest): RankingResponse {
	try {
		return { rankings: getRankings(request) };
	} catch {
		return { rankings: [], isFailed: true };
	}
}

function getRankings(request: RankingRequest): Ranking[] {
	const { battle } = request;
	if ("saved" in request) return rankSavedAttack(battle, request.saved);
	return "army" in request
		? rankCandidate(battle, request.candidate, request.army, loadouts)
		: rankListCandidate(battle, request.candidate);
}
