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
	/** What the datasheet says about the invulnerable save, such as "Against ranged attacks only" or "4+ against melee attacks". */
	invulnerableNote?: string;
	feelNoPain?: number;
	character?: boolean;
	/** Characteristics that only the full profile shows, as the datasheet writes them, such as 6" or 6+. */
	movement?: string;
	leadership?: string;
	objectiveControl?: string;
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
	/**
	 * Weapons that a model gives up to take this one: those of its type that it takes the place of, and others
	 * that its choice gives nothing in place of, such as the kustom shoota that a big choppa replaces.
	 */
	replaces: string[];
	/** How many more of it the wargear options allow. Missing if they don't say clearly. */
	limit?: WeaponLimit;
	/** Options that give models more weapons than they give up, which add this one. */
	added?: Addition[];
	/** Weapons that a model takes together with this one, such as the power fist that comes with an assault cannon. */
	comesWith?: string[];
	/**
	 * Those of them that take the place of a weapon that the model gives up, even if other options add them, such
	 * as the torturer's tool that comes with a hexrifle instead of twin torturer's tools.
	 */
	comesInPlace?: string[];
	/** The wargear that it comes with, such as a gun drone. There's one for each of those. */
	wargear?: string;
}

/** A number that can depend on the size of the unit, such as "1 for every 5 models". */
export interface Amount {
	count: number;
	/** Counts once for every so many models in the unit. */
	per?: number;
	/**
	 * Counts once for each model of this kind, by its index among the unit's models. With per, it only says
	 * which models it's for, such as in "For every 5 models in this unit, 1 Gunner".
	 */
	model?: number;
	/** Only counts if the unit has this many models, such as in "If this unit contains 10 models". */
	size?: { min?: number; max?: number };
}

export interface WeaponLimit {
	/** What each option that offers the weapon allows, added together. */
	offered: Amount[];
	/** The most that the unit can take, if a footnote says so. */
	max?: Amount[];
	/** Set if a model can't have two of it. */
	unique?: boolean;
	/**
	 * The options that offer it among other weapons that the models choose between, such as "one of the following".
	 * Missing if none do.
	 */
	shared?: SharedOffer[];
}

/**
 * What an option that offers several weapons to choose between allows, such as "one of the following": the room that
 * they share, since a model that takes one of them doesn't take another one with the same choice.
 */
export interface SharedOffer {
	/** Tells the options of a unit apart. */
	option: number;
	/** How many of this weapon the option allows, which is one of those that are offered. */
	amount: Amount;
	/** How many of the weapons that the option offers to choose between the models can have together. */
	room: Amount;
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
	/** Only affects the characters who are attached to its unit, whom its own models protect. */
	characters?: boolean;
	/** Only applies while this unit is attached to another one. */
	leading?: boolean;
	/** Depends on something that only the player knows, so it starts switched off. */
	optional?: boolean;
	/**
	 * The name of the only weapon that it affects, or of several, as in "Fidelis/Lance of Illumination". It can be about
	 * one of its profiles, as in "Reaper chain-cleaver - strike".
	 */
	weapon?: string;
}

/** A rule that can change a fight, but that the app doesn't count. */
export interface UncountedRule {
	name: string;
	/** Whether it's about the unit's own attacks or about those that target it, like an ability. */
	side: Ability["side"];
	/** Missing if it can be about both types of attacks. */
	attack?: AttackType;
	/** Whether it only helps other units, such as those that attack the same enemy unit after this one has shot. */
	forOthers?: boolean;
}

/** Something other than a weapon that models can take as well, such as a drone or a shield generator. */
export interface Wargear {
	name: string;
	/**
	 * What it does. Single abilities only change the model that has it, once for each piece of it, such as
	 * a shield drone's extra wound. The others change the whole unit once it has one, such as a guardian drone.
	 */
	abilities: Ability[];
	/**
	 * Set if any of the datasheet's models can use each piece of it, whoever has it, such as a token that changes a
	 * roll. What single abilities do is for all of those models then, once for each piece.
	 */
	pooled?: boolean;
	limit: WargearLimit;
	/** How many the models have before the player changes anything, such as every Bullgryn's slabshield. */
	standard?: Amount[];
	/**
	 * Weapons or other wargear that a model gives up to take this, such as the kustom shoota that paired krumpas
	 * replace, or the slabshield that a brute shield replaces.
	 */
	replaces?: string[];
	/**
	 * Weapons that a model takes together with it, such as the thunder hammer that comes with a storm shield.
	 * They take the place of what they replace themselves, such as lightning claws.
	 */
	comesWith?: string[];
}

export interface WargearLimit {
	/** The option that offers it, by its place in the list. Wargear of one option shares the room it gives. */
	option: number;
	/** How many models can take the option. */
	takers: Amount;
	/** The most of it that each of them can have. */
	each: number;
	/** The most pieces of wargear of the option that each of them can have together. */
	room: number;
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
	/** The ids of the detachments of those armies that can, which is often only one. */
	allyIn?: string[];
	/** What it costs, from the smallest to the largest size. */
	points: { models: number; cost: number }[];
	/** In upper case. */
	keywords: string[];
	models: ModelProfile[];
	weapons: Weapon[];
	abilities: Ability[];
	/** Left out if the models can't take any that changes a fight. */
	wargear?: Wargear[];
	/** The rules of its army that change a fight and are for it. Left out if there are none. */
	armyRules?: ArmyRule[];
	/** The ids of the units that this unit can lead or support. */
	leads: string[];
	/** The ids of the stratagems of detachments that can be used on it, including those that aren't counted. */
	stratagems: string[];
	/** The dice that its army keeps to use instead of rolling, such as "Miracle dice". */
	dice?: string;
	/** The rules of its datasheet that aren't among its abilities, although they can change a fight. */
	uncounted?: UncountedRule[];
}

/** A rule that the units of an army share, such as "Dark Pacts" or "Voice of Command". */
export interface ArmyRule {
	id: string;
	name: string;
	abilities: UnitAbility[];
	/** How many of its alternatives can be used at a time, if that's more than one, as in "activate up to two". */
	limit?: number;
	/** Whether units have it as allies in another army too, because it doesn't ask for their own army. */
	forAllies?: boolean;
}

/** A way of organising an army, which comes with its own rule, stratagems and enhancements. */
export interface Detachment {
	id: string;
	name: string;
	/** The army that can use it, such as "Space Marines". */
	army: string;
	/** What its rule does to the attacks of the army's units, and to those that target them. */
	abilities: UnitAbility[];
	/** Those that change a fight, for the characters of the army, and upgrades for its other units. */
	enhancements: Enhancement[];
	/** Keywords that its rule or its army gives to units, which its abilities, enhancements and stratagems can be for. */
	grants?: KeywordGrant[];
	/** The rules of an army that it gives to units that don't have them otherwise, such as allies. */
	gains?: (ArmyRule & UnitKeywords)[];
	/** The names of the army's rules that units don't have with it, or that its own rule includes. */
	loses?: string[];
	/** Its rules, enhancements and stratagems that aren't in the catalogue, although they can change a fight. */
	uncounted?: UncountedDetachmentRule[];
}

/** Something of a detachment that isn't counted, with the units that it's for. */
export interface UncountedDetachmentRule extends UncountedRule, UnitKeywords {
	/** The id of the stratagem, if it's one, which the units that it can target have among theirs. */
	stratagem?: string;
	/** Whether it's an enhancement, which only characters can have. */
	enhancement?: boolean;
}

/**
 * The units that a rule of an army is for, by their keywords, such as "friendly ADEPTUS ASTARTES VEHICLE units
 * (excluding WALKER units)". Each keyword is a list of words, in upper case.
 */
export interface UnitKeywords {
	/** A unit needs to have one of these. Missing if the rule is for every unit. */
	keywords?: string[];
	/** A unit mustn't have any of these. */
	excluded?: string[];
	/**
	 * Whether the rule is for models, as in "ADEPTUS CUSTODES CHARACTER models", which need the keywords themselves.
	 * Rules for units are for whole units, characters attached to them included, and a unit has the keywords of all
	 * of its models.
	 */
	models?: boolean;
}

/** An ability of a detachment's rule, which only the units with its keywords have. */
export interface UnitAbility extends Ability, UnitKeywords {
	/**
	 * Only one of the abilities of a rule that have this can be used at a time, as in "select one of the following",
	 * unless the rule has another limit.
	 */
	alternative?: boolean;
}

/** A keyword that a detachment gives to the units with other keywords, as in "friendly KELERMORPH models have KILLER". */
export interface KeywordGrant extends UnitKeywords {
	keyword: string;
	/** Whether only some of these units have it, which the player selects for the army. */
	selected?: boolean;
}

/** What a character model of the army can take, or a unit if it's an upgrade, for points. */
export interface Enhancement extends UnitKeywords {
	id: string;
	name: string;
	/** What it costs in points. */
	cost: number;
	/** Whether units that aren't characters can have it too. */
	upgrade?: boolean;
	/** Whether the unit can use every alternative of its army's rules at the same time, such as both imperatives. */
	unlimited?: boolean;
	/** What it does, to the models of the unit with the keywords if an ability has them, as an aura of the bearer. */
	abilities: UnitAbility[];
}

/** A stratagem that changes how a unit attacks, or how it's attacked. */
export interface Stratagem {
	id: string;
	name: string;
	/** Whose turn it changes attacks in, by the player who uses it: the one that it's used in, or both if it lasts. */
	turn: "own" | "opponent" | "either";
	/**
	 * The attacks that it can be used for, by the phase that it's used in, or those that come later if it lasts until
	 * then. Units fight after they charge, so mortal wounds in the Charge phase go with melee attacks.
	 */
	attacks: AttackType[];
	/** Whether it's used after the unit has charged. */
	charged?: boolean;
	/** Whether it's for shooting while the unit is engaged, or only while it isn't. Missing if it doesn't matter. */
	engaged?: boolean;
	/** Whether it only works against one enemy unit, as in "until that enemy unit has attacked". */
	againstOne?: boolean;
	/** The id of the detachment that it belongs to. Every army can use core stratagems, which have none. */
	detachment?: string;
	/**
	 * The keywords of the units that it changes a fight for, which need one of them. Missing if that's every unit that a
	 * core stratagem or its detachment lets it target.
	 */
	keywords?: string[];
	/** Units with one of these aren't among them. */
	excluded?: string[];
	/** Whether it's for one CHARACTER model of the unit, which the player selects. */
	forCharacter?: boolean;
	/** The ways that it can be used, such as one effect or another, or a stronger one for some units. */
	versions: StratagemVersion[];
}

/** A way to use a stratagem, for the units with its keywords if it does something else for others. */
export interface StratagemVersion extends UnitKeywords {
	/** What it costs in command points. */
	cp: number;
	/**
	 * What it does to the attacks of the unit, and to those that target it, or only to those of the models with the
	 * keywords of an ability.
	 */
	abilities: UnitAbility[];
}

export interface Catalogue {
	/** When the data was last changed, as an ISO date. */
	updated: string;
	units: Unit[];
	detachments: Detachment[];
	stratagems: Stratagem[];
}

/** What the full profile of a unit shows besides what the app uses. It's loaded once a full profile opens. */
export interface DatasheetDetails {
	abilities: ListedAbility[];
	/** In upper case, like the keywords of the unit, which include them. */
	factionKeywords: string[];
}

/** An ability that a datasheet lists, such as "Deep Strike" or "Oath of Moment", without the text of its rules. */
export interface ListedAbility {
	name: string;
	/** Core and faction abilities are shared by many datasheets, and wargear abilities come with wargear. */
	kind: "core" | "faction" | "datasheet" | "wargear";
}

/** The details of every unit of the catalogue, by the ids of the units. */
export interface DetailsCatalogue {
	updated: string;
	units: Record<string, DatasheetDetails>;
}
