import type { Effect } from "@/simulation/effects";
import type { AttackType, WeaponProfile } from "@/simulation/types";

/** Models of a unit that share the same name and characteristics. */
export interface ModelProfile {
	name: string;
	/** How many of them the unit has by default. */
	count: number;
	maxCount: number;
	toughness: number;
	wounds: number;
	/** 7 means the models have no armour save. */
	save: number;
	invulnerable?: number;
	/** Set when the invulnerable save only works against one type of attack. */
	invulnerableAgainst?: AttackType;
	feelNoPain?: number;
	character?: boolean;
}

export interface Weapon {
	name: string;
	type: AttackType;
	/** The attacker picks one of these each time the weapon is used. */
	profiles: WeaponProfile[];
	/** How many each model uses by default, in the same order as the unit's models. */
	used: number[];
	/** How many each model has, if that's more than it uses, like a pistol next to a rifle. */
	carried?: number[];
	/** Weapons that a model gives up to take this one. */
	replaces: string[];
	/** How many more of it the wargear options allow. Missing if they don't say clearly. */
	limit?: WeaponLimit;
	/** Options that give models more weapons than they give up, which offer this one. */
	added?: Addition[];
}

/** A number that can depend on the size of the unit, such as "1 for every 5 models". */
export interface Amount {
	count: number;
	/** Counts once for every so many models in the unit. */
	per?: number;
	/** Counts once for each model of this kind, by its index among the unit's models. */
	model?: number;
}

export interface WeaponLimit {
	/** What each option that offers the weapon allows, added together. */
	offered: Amount[];
	/** The most that the unit can take, if a footnote says so. */
	max?: Amount[];
	/** Set if a model can't have two of it. */
	unique?: boolean;
}

/** Extra weapons from an option, which all the weapons that it offers share. */
export interface Addition {
	/** Tells the options of a unit apart. */
	option: number;
	amount: Amount;
}

export interface Ability {
	name: string;
	/** Whether it changes the unit's own attacks or the attacks that target it. */
	side: "attack" | "defence";
	effects: Effect[];
	/** Only affects the model that has it, and not the rest of an attached unit. */
	single?: boolean;
	/** Only applies while this unit is attached to another one. */
	leading?: boolean;
	/** Depends on something that only the player knows, so it starts switched off. */
	optional?: boolean;
	/** The name of the only weapon that it affects. */
	weapon?: string;
}

export interface Unit {
	id: string;
	name: string;
	/** The book that it's from, such as "Blood Angels". */
	faction: string;
	/** Every army that it belongs to, such as "Space Marines" and "Blood Angels". */
	armies: string[];
	/** Other armies that can take it as an ally. */
	allyOf?: string[];
	/** What it costs, from the smallest to the largest size. */
	points: { models: number; cost: number }[];
	/** No longer part of the regular game. */
	legends?: boolean;
	/** In upper case. */
	keywords: string[];
	models: ModelProfile[];
	weapons: Weapon[];
	abilities: Ability[];
	/** The ids of the units that this unit can lead or support. */
	leads: string[];
	/** The ids of the stratagems that can be used on it, out of those in the catalogue. */
	stratagems: string[];
	/** The dice that its army keeps to use instead of rolling, such as "Miracle dice". */
	dice?: string;
}

/** A way of organising an army, which comes with its own stratagems. */
export interface Detachment {
	id: string;
	name: string;
	/** The army that can use it, such as "Space Marines". */
	army: string;
}

/** A stratagem that changes how a unit attacks, or how it's attacked. */
export interface Stratagem {
	id: string;
	name: string;
	/** Whose turn it's used in, by the player who uses it. */
	turn: "own" | "opponent" | "either";
	/** The attacks that it can be used for, by the phase that it's used in. */
	attacks: AttackType[];
	/** The id of the detachment that it belongs to. */
	detachment: string;
	/** The ways that it can be used, such as one effect or another, or a stronger one for some units. */
	versions: StratagemVersion[];
}

export interface StratagemVersion {
	/** What it costs in command points. */
	cp: number;
	/** What it does to the attacks of the unit, and to those that target it. */
	abilities: Ability[];
}

export interface Catalogue {
	/** When the data was last changed, as an ISO date. */
	updated: string;
	units: Unit[];
	detachments: Detachment[];
	stratagems: Stratagem[];
}
