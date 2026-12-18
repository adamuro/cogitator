import type { Unit } from "@/catalogue/types";
import { type Ranking, rankUnit } from "./ranking";
import type { Battle } from "./types";

/** A unit of an army to rank as the attacker of a battle. */
export interface RankingRequest {
	battle: Battle;
	unit: Unit;
	army: string;
}

export interface RankingResponse {
	/** Null if the unit can't attack the defender. */
	ranking: Ranking | null;
	/** Set if its fight couldn't be simulated. */
	isFailed?: boolean;
}

addEventListener("message", ({ data }: MessageEvent<RankingRequest>) => {
	postMessage(rank(data));
});

function rank({ battle, unit, army }: RankingRequest): RankingResponse {
	try {
		return { ranking: rankUnit(battle, unit, army) };
	} catch {
		return { ranking: null, isFailed: true };
	}
}
