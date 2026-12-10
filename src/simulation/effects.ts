import type { AttackType } from "./types";

export type Reroll = "ones" | "failed" | "nonCritical";

/** Limits an effect to some attacks. Everything that is set has to be true. */
export interface Condition {
	attack?: AttackType;
	/** Keywords the target needs, such as "MONSTER/VEHICLE". */
	target?: string;
	/** The attack's Strength is greater than the target's Toughness. */
	stronger?: boolean;
	/** Something that has to be true of the attacking unit. */
	situation?: "charged" | "stationary" | "halfRange";
	psychic?: boolean;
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
	/** Gives the weapon an ability, such as "LETHAL HITS". */
	| { type: "keyword"; value: string }
	/** Ignores the modifiers that make it harder to hit. */
	| { type: "ignoreHitModifiers" | "ignoreSkillModifiers" }
	/**
	 * Added to the defending model's characteristic. Wounds change the models before the fight, so they
	 * aren't part of the simulation.
	 */
	| { type: "toughness" | "save" | "wounds"; value: number }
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
