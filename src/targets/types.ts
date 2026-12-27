import type { SharedFight } from "@/battle/share";
import type { ModelProfile } from "@/catalogue/types";
import type { AttackType } from "@/simulation/types";

/** A unit that players want to destroy, with the best units for that of every army: what its page shows. */
export interface Target {
	/** Its datasheet. */
	id: string;
	name: string;
	/** Its name in a sentence, such as "a Leman Russ Battle Tank" or "the Silent King". */
	phrase: string;
	/** The army that it belongs to. */
	army: string;
	points: number;
	/** Its models, one of each kind that has characteristics of its own. */
	models: TargetModel[];
	/** The day on which something about it last changed, as YYYY-MM-DD. */
	updated: string;
	/** Every army that was compared, even if none of its units is an answer to the target. */
	armies: TargetArmy[];
	/** The best units of each army for each type of attack, the best first. */
	units: BestUnit[];
}

/** How many models of a kind the target has, and the characteristics that say how hard they are to destroy. */
export type TargetModel = Pick<
	ModelProfile,
	| "name"
	| "count"
	| "toughness"
	| "save"
	| "invulnerable"
	| "invulnerableAgainst"
	| "wounds"
	| "feelNoPain"
>;

export interface TargetArmy {
	name: string;
	/**
	 * The army whose units it can take as well, if it's a chapter. They're only listed there, so that the same Space
	 * Marines don't come up for each of the chapters.
	 */
	partOf?: string;
}

/** A unit that destroys the target with few points. */
export interface BestUnit {
	/** The army that it's one of the best units of. */
	army: string;
	type: AttackType;
	/** The names of its datasheet, and of the character that it's better with, if there is one. */
	names: string[];
	/** The weapons that do most of the damage, the one that does the most first. */
	weapons: { name: string; count?: number }[];
	/** What it costs. */
	points: number;
	/** The points of units like it that it takes to destroy the target on average. */
	needed: number;
	/** Its attack on the target, which the app opens. */
	fight: SharedFight;
}
