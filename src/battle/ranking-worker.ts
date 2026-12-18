import { type Candidate, type Ranking, rankCandidate } from "./ranking";
import type { Battle, BattleUnit } from "./types";

/** A unit of an army to rank as the attacker of a battle. */
export interface RankingRequest {
	battle: Battle;
	candidate: Candidate;
	army: string;
}

export interface RankingResponse {
	/** The unit on its own and with its best characters, as far as they can attack the defender. */
	rankings: Ranking[];
	/** Set if its fights couldn't be simulated. */
	isFailed?: boolean;
}

/** The characters with their best weapons. They stay the same, since a worker only ranks units for one battle. */
const loadouts = new Map<string, BattleUnit>();

addEventListener("message", ({ data }: MessageEvent<RankingRequest>) => {
	postMessage(rank(data));
});

function rank({ battle, candidate, army }: RankingRequest): RankingResponse {
	try {
		return { rankings: rankCandidate(battle, candidate, army, loadouts) };
	} catch {
		return { rankings: [], isFailed: true };
	}
}
