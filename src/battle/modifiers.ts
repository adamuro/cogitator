import type { Effect } from "@/simulation/effects";
import type { BattleAbility } from "./types";

export interface ModifierGroup {
	title: string;
	effects: Effect[];
}

/**
 * The modifiers that players need most often: those that stratagems, army and detachment rules, enhancements and
 * the auras of other units give most often, which players set by hand.
 */
export const COMMON_MODIFIERS: Record<BattleAbility["side"], Effect[]> = {
	attack: [
		{ type: "hitRoll", value: 1 },
		{ type: "rerollHits", value: "ones" },
		{ type: "rerollHits", value: "failed" },
		{ type: "limitedReroll", value: 1, rolls: ["hit"] },
		{ type: "keyword", value: "SUSTAINED HITS 1" },
		{ type: "keyword", value: "LETHAL HITS" },
		{ type: "keyword", value: "IGNORES COVER" },
		{ type: "woundRoll", value: 1 },
		{ type: "rerollWounds", value: "ones" },
		{ type: "rerollWounds", value: "failed" },
		{ type: "limitedReroll", value: 1, rolls: ["wound"] },
		{ type: "keyword", value: "DEVASTATING WOUNDS" },
		{ type: "attacks", value: 1 },
		{ type: "strength", value: 1 },
		{ type: "ap", value: 1 },
		{ type: "damage", value: 1 },
		{ type: "limitedReroll", value: 1, rolls: ["damage"] },
	],
	defence: [
		{ type: "hitRoll", value: -1 },
		{ type: "woundRoll", value: -1 },
		{ type: "toughness", value: 1 },
		{ type: "ap", value: -1 },
		{ type: "invulnerable", value: 4 },
		{ type: "damage", value: -1 },
		{ type: "feelNoPain", value: 5 },
	],
};

/**
 * Everything else that can be given to one or all weapons, for example because of a stratagem. Other
 * weapon abilities can be typed in.
 */
export const ATTACK_MODIFIERS: ModifierGroup[] = [
	{
		title: "Hit rolls",
		effects: [
			{ type: "hitRoll", value: 1 },
			{ type: "hitRoll", value: -1 },
			{ type: "rerollHits", value: "ones" },
			{ type: "rerollHits", value: "failed" },
			{ type: "rerollHits", value: "nonCritical" },
			{ type: "limitedReroll", value: 1, rolls: ["hit"] },
			{ type: "keyword", value: "SUSTAINED HITS 1" },
			{ type: "keyword", value: "SUSTAINED HITS 2" },
			{ type: "keyword", value: "SUSTAINED HITS D3" },
			{ type: "keyword", value: "LETHAL HITS" },
			{ type: "criticalHits", value: 5 },
			{ type: "keyword", value: "HEAVY" },
			{ type: "keyword", value: "TORRENT" },
			{ type: "keyword", value: "IGNORES COVER" },
			{ type: "noCover" },
			{ type: "skill", value: 1 },
			{ type: "ignoreHitModifiers" },
			{ type: "ignoreSkillModifiers" },
			{ type: "substituteHit", value: 6 },
		],
	},
	{
		title: "Wound rolls",
		effects: [
			{ type: "woundRoll", value: 1 },
			{ type: "woundRoll", value: -1 },
			{ type: "rerollWounds", value: "ones" },
			{ type: "rerollWounds", value: "failed" },
			{ type: "rerollWounds", value: "nonCritical" },
			{ type: "limitedReroll", value: 1, rolls: ["wound"] },
			{ type: "keyword", value: "DEVASTATING WOUNDS" },
			{ type: "keyword", value: "TWIN-LINKED" },
			{ type: "keyword", value: "LANCE" },
			{ type: "criticalWounds", value: 5 },
			{ type: "keyword", value: "ANTI-INFANTRY 4+" },
			{ type: "keyword", value: "ANTI-VEHICLE 4+" },
			{ type: "keyword", value: "ANTI-MONSTER 4+" },
			{ type: "strength", value: 1 },
			{ type: "strength", value: 2 },
			{ type: "targetToughness", value: -1 },
			{ type: "ignoreWoundModifiers" },
			{ type: "substituteWound", value: 6 },
		],
	},
	{
		title: "Saves and damage",
		effects: [
			{ type: "ap", value: 1 },
			{ type: "ap", value: 2 },
			{ type: "damage", value: 1 },
			{ type: "rerollDamage", value: "failed" },
			{ type: "limitedReroll", value: 1, rolls: ["damage"] },
			{ type: "substituteDamage", value: 6 },
			{ type: "keyword", value: "MELTA 2" },
			{ type: "keyword", value: "PRECISION" },
		],
	},
	{
		title: "Attacks",
		effects: [
			{ type: "attacks", value: 1 },
			{ type: "attacks", value: 2 },
			{ type: "keyword", value: "RAPID FIRE 1" },
			{ type: "keyword", value: "RAPID FIRE 2" },
			{ type: "keyword", value: "BLAST 1" },
			{ type: "keyword", value: "CLEAVE 1" },
		],
	},
	{
		title: "Other abilities",
		effects: [
			{ type: "keyword", value: "CLOSE-QUARTERS" },
			{ type: "keyword", value: "INDIRECT FIRE" },
			{ type: "keyword", value: "PSYCHIC" },
			{ type: "keyword", value: "HAZARDOUS" },
		],
	},
];

export const DEFENCE_MODIFIERS: ModifierGroup[] = [
	{
		title: "Hit and wound rolls",
		effects: [
			{ type: "hitRoll", value: -1 },
			{ type: "stealth" },
			{ type: "woundRoll", value: -1 },
			{ type: "woundRoll", value: -1, when: { stronger: true } },
			{ type: "toughness", value: 1 },
			{ type: "strength", value: -1 },
			{ type: "attacks", value: -1 },
		],
	},
	{
		title: "Saves",
		effects: [
			{ type: "ap", value: -1 },
			{ type: "save", value: 1 },
			{ type: "rerollSaves", value: "ones" },
			{ type: "rerollSaves", value: "failed" },
			{ type: "limitedReroll", value: 1, rolls: ["save"] },
			{ type: "invulnerable", value: 6 },
			{ type: "invulnerable", value: 5 },
			{ type: "invulnerable", value: 4 },
			{ type: "substituteSave", value: 6 },
		],
	},
	{
		title: "Damage",
		effects: [
			{ type: "damage", value: -1 },
			{ type: "halfDamage" },
			{ type: "feelNoPain", value: 6 },
			{ type: "feelNoPain", value: 5 },
			{ type: "feelNoPain", value: 4 },
			{ type: "mortalFeelNoPain", value: 5 },
			{ type: "mortalFeelNoPain", value: 4 },
			{ type: "zeroDamage", value: 1 },
			{ type: "zeroDamage", value: 2 },
			{ type: "zeroUnsavedDamage", value: 1 },
			{ type: "zeroFirstUnsavedDamage", value: 1 },
		],
	},
];

/** The keywords that make a difference to some attacks or core stratagems. Others can be typed in. */
export const UNIT_KEYWORDS = [
	"INFANTRY",
	"VEHICLE",
	"MONSTER",
	"FLY",
	"CHARACTER",
	"PSYKER",
	"DAEMON",
	"TITANIC",
	"TOWERING",
	"WALKER",
	"FORTIFICATION",
	"GRENADES",
	"SMOKE",
];
