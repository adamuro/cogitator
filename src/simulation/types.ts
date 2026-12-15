import type { Effect } from "./effects";

export type AttackType = "ranged" | "melee";

export interface WeaponProfile {
	/** Set when a weapon has several profiles to choose from, such as "Supercharge". */
	name?: string;
	range?: number;
	/** A number or a dice roll, such as "2" or "D6+3". */
	attacks: string;
	/** Ballistic or Weapon Skill. Left out for weapons that hit automatically. */
	skill?: number;
	strength: number;
	/** Stored as a positive number: 2 means AP-2. */
	ap: number;
	damage: string;
	keywords: string[];
}

export interface AttackingWeapon {
	id: string;
	type: AttackType;
	/** How many of this weapon are used. */
	count: number;
	profile: WeaponProfile;
	/** Modifiers that apply to this weapon's attacks. */
	effects: Effect[];
	/** Set for a rule that inflicts mortal wounds, such as Explosives, which goes with the weapons of the attack. */
	mortalWounds?: MortalWounds;
}

/** Dice that inflict a mortal wound each if they're high enough. The attacks of the profile are the dice. */
export interface MortalWounds {
	/** The rule that they come from. */
	name: string;
	/** The lowest result that inflicts one. */
	roll: number;
	/** The most that they inflict. */
	max?: number;
	/** The highest result that inflicts one on the attacking unit itself. */
	backfire?: number;
	/** The keywords that the target needs, as in the condition of an effect. */
	target?: string;
}

/** Facts about the fight that switch weapon abilities and modifiers on. */
export interface Situation {
	/** The target is within half of the weapon's range. */
	halfRange: boolean;
	/** The attacking unit did not move. */
	stationary: boolean;
	/** The attacking unit charged this turn. */
	charged: boolean;
	/** The target has the benefit of cover. */
	cover: boolean;
	/** The attacker shoots down from terrain, or is towering and close. */
	plungingFire: boolean;
	/** The attacker or a targeted Monster or Vehicle is engaged. */
	engaged: boolean;
	/** The attack is made with snap shooting, such as Fire Overwatch. */
	snapShooting: boolean;
	/** Indirect Fire weapons shoot at a target the attacker cannot see. */
	indirect: boolean;
	/** A friendly unit can see the target of indirect fire. */
	spotted: boolean;
}

export interface Attack {
	/** In the order in which they are resolved. */
	weapons: AttackingWeapon[];
	situation: Situation;
}

/** Models of the target unit that share the same characteristics. */
export interface TargetGroup {
	id: string;
	models: number;
	toughness: number;
	wounds: number;
	/** 7 means the models have no armour save. */
	save: number;
	/** Characters are always the last to be attacked, unless the attack has Precision. */
	character: boolean;
	/** These models lead or support the unit, so their Toughness only counts once they're alone. */
	attached: boolean;
	/** Modifiers that only apply to these models. */
	effects: Effect[];
}

export interface Target {
	/** In the order in which the defender wants to lose them. */
	groups: TargetGroup[];
	/** In upper case. */
	keywords: string[];
	/** Modifiers that apply to every attack against the unit. */
	effects: Effect[];
}

export interface Fight {
	attack: Attack;
	target: Target;
}

export interface Distribution {
	mean: number;
	/** Standard deviation. */
	deviation: number;
	/** The chance of each exact result, indexed by that result. */
	chances: number[];
}

export interface WeaponResult {
	id: string;
	attacks: Distribution;
	hits: Distribution;
	wounds: Distribution;
	/** Attacks that got past the saving throws. */
	unsaved: Distribution;
	/** Wounds the target actually lost. */
	damage: Distribution;
	/** Damage beyond the last wound of a model. */
	wasted: Distribution;
	slain: Distribution;
	/** The chance that the target was already destroyed before this weapon attacked. */
	idle: number;
}

export interface GroupResult {
	id: string;
	models: number;
	/** The wounds of each model. */
	wounds: number;
	slain: Distribution;
	damage: Distribution;
}

/** The steps of an attack, from the attacks that are made to the models that are slain. */
export const STEPS = [
	"attacks",
	"hits",
	"wounds",
	"unsaved",
	"damage",
	"slain",
] as const;
export type Step = (typeof STEPS)[number];

export interface SimulationResult extends Record<Step, Distribution> {
	runs: number;
	/** The chance that the whole unit is destroyed. */
	destroyed: number;
	weapons: WeaponResult[];
	groups: GroupResult[];
}
