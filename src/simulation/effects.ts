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
	/** Added to the defending model's characteristic. */
	| { type: "toughness" | "save"; value: number }
	/** The roll the defending model needs. */
	| {
			type: "invulnerable" | "feelNoPain" | "mortalFeelNoPain";
			value: number;
	  }
	| { type: "halfDamage" }
	| { type: "cover" };

/** A modifier from an ability, stratagem or anything else that changes an attack. */
export type Effect = EffectValue & { when?: Condition };

export type EffectType = Effect["type"];
