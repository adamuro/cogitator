import type { AttackType } from "./types";

export type Reroll = "ones" | "onesAndTwos" | "failed" | "nonCritical";

/**
 * The rolls that a rule for a few of them, such as "re-roll one Hit roll", can be used for. Saves are the defender's, and
 * the others are the attacker's: "attacks" is a roll for how many attacks a weapon makes.
 */
export type LimitedRoll = "attacks" | "hit" | "wound" | "damage" | "save";

/**
 * How many dice a rule rolls for mortal wounds, if that isn't a number: one for each model of the unit, of the part of
 * the unit that has the rule, or of the target, or one for each point of a model's Toughness or Wounds.
 */
export type MortalDice = "models" | "part" | "targets" | "toughness" | "wounds";

/** Limits an effect to some attacks. Everything that is set has to be true. */
export interface Condition {
	attack?: AttackType;
	/** Keywords the target needs, such as "MONSTER/VEHICLE". */
	target?: string;
	/** The attack's Strength is greater than the target's Toughness. */
	stronger?: boolean;
	/** Something that has to be true of the attacking unit. */
	situation?: "charged" | "stationary" | "halfRange";
	/** The Damage characteristic of the weapon, before anything changes it. */
	damage?: number;
	/** Whether the attack is psychic. */
	psychic?: boolean;
	/**
	 * The abilities that make the weapon one of a kind, of which it needs one, such as "TORRENT" or "MELTA/TORRENT", or
	 * which it mustn't have, such as "NON-ONE SHOT".
	 */
	weapon?: string;
	/** Only attacks that are critical wounds, which can have Precision or a better AP. */
	criticalWound?: true;
}

type EffectValue =
	/** Added to the roll. Hit and wound rolls never change by more than 1 in total. */
	| { type: "hitRoll" | "woundRoll"; value: number }
	/** Added to the weapon's characteristic. Positive numbers are always an improvement. */
	| { type: "skill" | "attacks" | "strength" | "ap" | "damage"; value: number }
	/**
	 * Takes the place of the weapon's characteristic, which other effects then change. A model that's attacked can have a
	 * rule that changes the Damage of those attacks, such as to 1.
	 */
	| { type: "newSkill" | "newAttacks" | "newAp" | "newDamage"; value: number }
	/** The lowest unmodified roll that is a critical. */
	| { type: "criticalHits" | "criticalWounds"; value: number }
	/** Every roll that succeeds is a critical. */
	| { type: "onlyCriticalHits" | "onlyCriticalWounds" }
	/** The lowest unmodified roll that hits, whatever the weapon's skill is. */
	| { type: "lowestHit"; value: number }
	/** The unmodified roll that hits with snap shooting, instead of a 6. */
	| { type: "snapHits"; value: number }
	| {
			type:
				| "rerollAttacks"
				| "rerollHits"
				| "rerollWounds"
				| "rerollDamage"
				| "rerollSaves"
				/** Only counts while the invulnerable save is the better one. */
				| "rerollInvulnerableSaves";
			value: Reroll;
	  }
	/**
	 * A side can re-roll this many rolls of the activation, each one of the listed kinds, as in "re-roll one Hit roll"
	 * or "re-roll one Hit roll or one Wound roll". It decides after each roll, and uses them once that gains at least
	 * as much as they're worth for the rolls still to come. Of several dice rolled together, it re-rolls one.
	 */
	| { type: "limitedReroll"; value: number; rolls: LimitedRoll[] }
	/**
	 * A side can change the results of this many rolls of the activation to an unmodified 6, each one of the listed
	 * kinds. Unlike a die that replaces a roll, it decides once it has seen the results, like with a limited re-roll. It
	 * can change any roll, even one that was re-rolled or can't be.
	 */
	| { type: "changeToSix"; value: number; rolls: LimitedRoll[] }
	/**
	 * Besides its attacks, the unit rolls some D6, and each one of at least the value inflicts mortal wounds on the
	 * target, up to the maximum for all of them.
	 */
	| {
			type: "mortalWounds";
			value: number;
			dice: number | MortalDice;
			/** How many each dice inflicts, such as "D3", if that isn't one. */
			wounds?: string;
			/** What each dice inflicts instead from higher values on, from the lowest to the highest. */
			more?: { value: number; wounds: string }[];
			max?: number;
			/** Each dice up to this value inflicts mortal wounds on the unit itself. */
			backfire?: number;
			/** How many those are, if that isn't one. */
			ownWounds?: string;
			/**
			 * Set if the unit rolls the dice after its attacks rather than before, which can need one of them to have hit.
			 */
			after?: "attacks" | "hits";
			/** Abilities of weapons that the mortal wounds have too. */
			keywords?: ("PSYCHIC" | "PRECISION")[];
	  }
	/** Gives the weapon an ability, such as "LETHAL HITS". */
	| { type: "keyword"; value: string }
	/** Takes an ability away from the weapon whatever its value is, such as "BLAST". */
	| { type: "lostKeyword"; value: string }
	/** Ignores the modifiers that make the roll or the characteristic worse. */
	| {
			type:
				| "ignoreHitModifiers"
				| "ignoreSkillModifiers"
				| "ignoreWoundModifiers"
				| "ignoreStrengthModifiers"
				| "ignoreApModifiers"
				| "ignoreDamageModifiers";
	  }
	/** Being engaged doesn't make the hit rolls of the unit worse. */
	| { type: "noEngagedPenalty" }
	/** The unit can shoot at what it's engaged with even with Blast weapons. */
	| { type: "engagedBlast" }
	/** Added to the rolls for whether Hazardous weapons hurt the unit that uses them, or re-rolls those that do. */
	| { type: "hazardRoll"; value: number }
	| { type: "rerollHazards" }
	/** Added to the characteristic of the models that are attacked, because of something that the attacker has. */
	| { type: "targetToughness" | "targetSave"; value: number }
	/**
	 * Added to the defending model's characteristic. Wounds change the models before the fight, so they
	 * aren't part of the simulation.
	 */
	| { type: "toughness" | "wounds"; value: number }
	/** The best value is as far as it can improve a save, such as 3 if it can't make it better than 3+. */
	| { type: "save"; value: number; best?: number }
	/** Takes the place of the defending model's Save characteristic if it's better. */
	| { type: "newSave"; value: number }
	/** The roll the defending model needs. */
	| {
			type: "invulnerable" | "feelNoPain" | "mortalFeelNoPain";
			value: number;
	  }
	| { type: "halfDamage" }
	/** The unit has the benefit of cover. With Stealth, it keeps that even against weapons that ignore cover. */
	| { type: "cover" | "stealth" }
	/** The target can't have the benefit of cover, not even from Stealth, because of something that the attacker has. */
	| { type: "noCover" }
	/**
	 * One roll of the activation is an unmodified roll of this value instead, like with a Miracle dice. Each
	 * side uses it where it makes the biggest difference, and the defender decides before rolling the save.
	 */
	| { type: SubstituteType; value: number }
	/**
	 * The defender changes the Damage of this many attacks to 0, choosing the most damaging ones. It decides after
	 * rolling the saves and before rolling the damage. Some rules are only for attacks whose saves failed, so they
	 * can't change Devastating Wounds.
	 */
	| { type: "zeroDamage" | "zeroUnsavedDamage"; value: number }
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

/** The ways in which a side can change a few of its rolls. */
export type LimitedChange = "limitedReroll" | "changeToSix";

/** Whether an effect can change this type of attack, or any attack at all without a type. */
export function isForAttack({ when }: Effect, type?: AttackType): boolean {
	return !when?.attack || !type || when.attack === type;
}

export type EffectType = Effect["type"];
