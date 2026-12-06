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
	/** Weapons that a model gives up to take this one. */
	replaces: string[];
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
}

export interface Catalogue {
	/** When the data was last changed, as an ISO date. */
	updated: string;
	units: Unit[];
}
