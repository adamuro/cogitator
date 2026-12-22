import {
	type Candidate,
	type ListCandidate,
	type Ranking,
	rankCandidate,
	rankListCandidate,
} from "./ranking";
import type { Battle, BattleUnit } from "./types";

/** A unit to rank: one of an army, which gets its best weapons, or one of a list, which keeps those of the list. */
export type RankedCandidate =
	| { candidate: Candidate; army: string }
	| { candidate: ListCandidate };

/** A unit to rank as the attacker of a battle. */
export type RankingRequest = RankedCandidate & { battle: Battle };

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

function rank(request: RankingRequest): RankingResponse {
	try {
		return {
			rankings:
				"army" in request
					? rankCandidate(
							request.battle,
							request.candidate,
							request.army,
							loadouts,
						)
					: rankListCandidate(request.battle, request.candidate),
		};
	} catch {
		return { rankings: [], isFailed: true };
	}
}
