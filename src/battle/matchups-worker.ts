import { getMatchups, type Matchup } from "./matchups";
import type { ListCandidate } from "./ranking";
import type { Battle } from "./types";

/** The units of a list to try against the defender of a battle. */
export interface MatchupsRequest {
	battle: Battle;
	candidates: ListCandidate[];
}

export interface MatchupsResponse {
	matchups: Matchup[];
	/** Set if the fights couldn't be simulated. */
	isFailed?: boolean;
}

addEventListener("message", ({ data }: MessageEvent<MatchupsRequest>) => {
	postMessage(tryOut(data));
});

function tryOut({ battle, candidates }: MatchupsRequest): MatchupsResponse {
	try {
		return { matchups: getMatchups(battle, candidates) };
	} catch {
		return { matchups: [], isFailed: true };
	}
}
