import type {
	Ability,
	ArmyRule,
	Detachment,
	Enhancement,
	ModelProfile,
	Stratagem,
	Unit,
	Wargear,
	Weapon,
} from "@/catalogue/types";
import type { Effect } from "@/simulation/effects";
import type { AttackType, Situation } from "@/simulation/types";

export interface BattleModel extends ModelProfile {
	id: string;
	partId: string;
	/** Added by the player, like everything else that's custom. */
	custom?: boolean;
}

export interface BattleWeapon extends Omit<Weapon, "used" | "carried"> {
	id: string;
	partId: string;
	/** How many each model uses by default, by the id of the model. */
	usedBy: Record<string, number>;
	/** How many each model has, by the id of the model, if that's more than it uses. */
	carriedBy?: Record<string, number>;
	/** How many more or fewer are used than by default. */
	extra: number;
	/**
	 * How many more or fewer than the models carry are used while the unit is engaged, if the player changed that for its
	 * sidearms, or for what can take their place.
	 */
	engagedExtra?: number;
	/** The index of the chosen profile. */
	profile: number;
	/** Modifiers that only affect this weapon. */
	effects: Effect[];
	custom?: boolean;
}

export interface BattleAbility extends Ability {
	id: string;
	partId: string;
	active: boolean;
	custom?: boolean;
	/** The id of the models that it's for, of which only one has it, such as a character that the player selected. */
	model?: string;
}

/** Wargear such as drones or shield generators, which the models can take as well as their weapons. */
export interface BattleWargear extends Wargear {
	id: string;
	partId: string;
	/**
	 * How many more or fewer pieces the player chose than the models have from the start, which can be more
	 * than they have room for.
	 */
	extra: number;
}

/** A datasheet that a unit consists of. */
export interface BattlePart {
	id: string;
	name: string;
	keywords: string[];
	/** Missing if the price isn't known. */
	points?: Unit["points"];
	/** Every army that it belongs to. It's an ally in others. */
	armies?: string[];
	/** The rules of its army that are for it. Allies in another army only have those that don't ask for their own. */
	armyRules?: ArmyRule[];
	custom?: boolean;
}

/** A rule of the army, which the whole unit shares. */
export interface BattleArmyRule extends ArmyRule {
	/** What the player switched on or off, by its index, where that isn't how it starts. */
	switched?: Record<number, boolean>;
}

/**
 * An enhancement that a unit has, which is one of its characters', or an upgrade for the whole unit. A unit can only
 * have one, the characters attached to it included.
 */
export interface BattleEnhancement extends Enhancement {
	/** The id of the detachment that it comes from. */
	detachment: string;
	/** The id of the part that has it. */
	bearer: string;
	/** The rules that the player switched on or off, by their index, where that isn't how they start. */
	switched?: Record<number, boolean>;
}

/**
 * A unit that's set up for a fight, together with the characters attached to it. It has its own copy
 * of all the data, so everything about it can be changed.
 */
export interface BattleUnit {
	/** The army that the player has chosen it from. Detachments of another army that takes it as an ally replace it. */
	army?: string;
	/** The first one is the unit that the others are attached to. */
	parts: BattlePart[];
	/** In the order in which the defender wants to lose them. */
	models: BattleModel[];
	/** In the order in which they attack. */
	weapons: BattleWeapon[];
	abilities: BattleAbility[];
	/** Left out if the models can't take any. */
	wargear?: BattleWargear[];
	enhancement?: BattleEnhancement;
	/** What the player switched of the rules of its army, by their ids. */
	switched?: Record<string, Record<number, boolean>>;
}

/** A stratagem that's used in the fight. */
export interface BattleStratagem extends Stratagem {
	/** The index of the version that's used. */
	version: number;
	/** The id of the CHARACTER model that it's used for, if the player selects one. */
	model?: string;
}

/** A detachment that the army of a side is organised in, whose rules its units with their keywords have. */
export interface BattleDetachment extends Detachment {
	/** The rules that the player switched on or off, by their index, where that isn't how they start. */
	switched?: Record<number, boolean>;
}

export type Side = "attacker" | "defender";

export interface Battle {
	attacker: BattleUnit | null;
	defender: BattleUnit | null;
	attackType: AttackType;
	situation: Situation;
	/** What each side uses in this fight, which ends with it. A unit can only be targeted with one. */
	stratagems: Record<Side, BattleStratagem | null>;
	/** What each side's army is organised in, which can be several detachments. */
	detachments: Record<Side, BattleDetachment[]>;
	/**
	 * The units that attack the same target after the attacker, in their order, each as a fight with just that side.
	 * Missing if there are none.
	 */
	others?: Battle[];
}
