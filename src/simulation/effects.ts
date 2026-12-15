import type { AttackType } from "./types";

export type Reroll = "ones" | "onesAndTwos" | "failed" | "nonCritical";

/**
 * The rolls that a limited re-roll, such as "re-roll one Hit roll", can be used for. Saves are the defender's, and the
 * others are the attacker's: "attacks" is a roll for how many attacks a weapon makes.
 */
export type LimitedRoll = "attacks" | "hit" | "wound" | "damage" | "save";

/** Limits an effect to some attacks. Everything that is set has to be true. */
export interface Condition {
	attack?: AttackType;
	/** Keywords the target needs, such as "MONSTER/VEHICLE". */
	target?: string;
	/** The attack's Strength is greater than the target's Toughness. */
	stronger?: boolean;
	/** Something that has to be true of the attacking unit. */
	situation?: "charged" | "stationary" | "halfRange";
	/** Whether the attack is psychic. */
	psychic?: boolean;
	/** The abilities that make the weapon one of a kind, of which it needs one, such as "TORRENT" or "MELTA/TORRENT". */
	weapon?: string;
}

type EffectValue =
	/** Added to the roll. Hit and wound rolls never change by more than 1 in total. */
	| { type: "hitRoll" | "woundRoll"; value: number }
	/** Added to the weapon's characteristic. Positive numbers are always an improvement. */
	| { type: "skill" | "attacks" | "strength" | "ap" | "damage"; value: number }
	/** The lowest unmodified roll that is a critical. */
	| { type: "criticalHits" | "criticalWounds"; value: number }
	| {
			type: "rerollHits" | "rerollWounds" | "rerollDamage" | "rerollSaves";
			value: Reroll;
	  }
	/**
	 * A side can re-roll this many rolls of the activation, each one of the listed kinds, as in "re-roll one Hit roll"
	 * or "re-roll one Hit roll or one Wound roll". It decides after each roll, and uses them once that gains at least
	 * as much as they're worth for the rolls still to come. Of several dice rolled together, it re-rolls one.
	 */
	| { type: "limitedReroll"; value: number; rolls: LimitedRoll[] }
	/**
	 * Before its attacks, the unit rolls some D6, and each one of at least the value inflicts a mortal wound on the
	 * target, up to the maximum. There are as many dice as the number, or as the unit has models, or as one of them has
	 * Toughness. Each dice up to the backfire inflicts a mortal wound on the unit itself.
	 */
	| {
			type: "mortalWounds";
			value: number;
			dice: number | "models" | "toughness";
			max?: number;
			backfire?: number;
	  }
	/** Gives the weapon an ability, such as "LETHAL HITS". */
	| { type: "keyword"; value: string }
	/** Ignores the modifiers that make it harder to hit or wound. */
	| {
			type:
				| "ignoreHitModifiers"
				| "ignoreSkillModifiers"
				| "ignoreWoundModifiers";
	  }
	/** Added to the characteristic of the models that are attacked, because of something that the attacker has. */
	| { type: "targetToughness" | "targetSave"; value: number }
	/**
	 * Added to the defending model's characteristic. Wounds change the models before the fight, so they
	 * aren't part of the simulation.
	 */
	| { type: "toughness" | "wounds"; value: number }
	/** The best value is as far as it can improve a save, such as 3 if it can't make it better than 3+. */
	| { type: "save"; value: number; best?: number }
	/** The roll the defending model needs. */
	| {
			type: "invulnerable" | "feelNoPain" | "mortalFeelNoPain";
			value: number;
	  }
	| { type: "halfDamage" }
	| { type: "cover" }
	/**
	 * One roll of the activation is an unmodified roll of this value instead, like with a Miracle dice. Each
	 * side uses it where it makes the biggest difference, and the defender decides before rolling the save.
	 */
	| { type: SubstituteType; value: number }
	/**
	 * The defender changes the Damage of this many attacks to 0 once their saves fail, choosing the most
	 * damaging ones. It decides after rolling the saves and before rolling the damage.
	 */
	| { type: "zeroUnsavedDamage"; value: number }
	/** The Damage of the first attacks whose saves fail changes to 0, this many of them, without a choice. */
	| { type: "zeroFirstUnsavedDamage"; value: number };

/** The rolls that a die can replace, by the effect that replaces them. */
export const SUBSTITUTES = {
	substituteHit: "hit",
	substituteWound: "wound",
	substituteDamage: "damage",
	substituteSave: "save",
} as const;

export type SubstituteType = keyof typeof SUBSTITUTES;
export type SubstitutedRoll = (typeof SUBSTITUTES)[SubstituteType];
export type SubstituteEffect = Extract<Effect, { type: SubstituteType }>;

export function isSubstitute(effect: Effect): effect is SubstituteEffect {
	return effect.type in SUBSTITUTES;
}

/** A modifier from an ability, stratagem or anything else that changes an attack. */
export type Effect = EffectValue & { when?: Condition };

export type EffectType = Effect["type"];
