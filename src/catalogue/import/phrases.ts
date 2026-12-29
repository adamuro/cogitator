import type {
	Condition,
	Effect,
	LimitedChange,
	LimitedRoll,
	Reroll,
} from "@/simulation/effects";
import { isSimulated, parseKeyword } from "@/simulation/keywords";
import type { AttackType } from "@/simulation/types";
import type { Ability } from "../types";

/** A phrase that is read and then removed from the text, so only unknown words are left. */
interface Phrase<T> {
	pattern: RegExp;
	read: (match: string[]) => T;
	/** The group of the match that says whose attacks are affected, which stays for the subjects. */
	subject?: number;
}

/** Whose attacks are affected. */
interface Subject {
	side: Ability["side"];
	attack?: string;
	/** "This model" instead of "this unit". */
	single: boolean;
	/** Only psychic attacks, as in "each time this model makes a psychic attack". */
	psychic?: boolean;
}

const CHARACTERISTICS = {
	a: "attacks",
	attacks: "attacks",
	s: "strength",
	strength: "strength",
	ap: "ap",
	"armour penetration": "ap",
	d: "damage",
	damage: "damage",
	bs: "skill",
	ws: "skill",
	"ballistic skill": "skill",
	"weapon skill": "skill",
	t: "toughness",
	toughness: "toughness",
	sv: "save",
	save: "save",
} as const;

/** The type of weapon that uses each skill. */
const SKILLS = {
	bs: "ranged",
	"ballistic skill": "ranged",
	ws: "melee",
	"weapon skill": "melee",
} as const;

const CHARACTERISTIC_LIST = `((?:(?:${Object.keys(CHARACTERISTICS)
	.sort((a, b) => b.length - a.length)
	.join("|")})\\b(?:, | and )?)+)`;

const TARGET_KEYWORD =
	"(?:monster|vehicle|infantry|character|titanic|towering|psyker|mounted|walker|beast|swarm|daemon|fortification|fly)s?";
const TARGET_KEYWORDS = `(${TARGET_KEYWORD}(?:(?:, | and | or | of | ?/ ?)${TARGET_KEYWORD})*)`;

/** An ability that rules name a kind of weapon by, as in "Torrent weapons" or "[MELTA]/[TORRENT] attacks". */
const WEAPON_KIND =
	"\\[?(?:blast|close-quarters|heavy|melta|rapid fire|torrent|twin-linked)\\]?";
const WEAPON_KINDS = `(${WEAPON_KIND}(?: ?/ ?${WEAPON_KIND})*)`;

/** Weapons of both types, which aren't limited to one. */
const BOTH_WEAPONS = "(?:ranged and melee|melee and ranged) ";

/** How rules name the unit or the model that they're about, but not as in "this model's weapons". */
export const OWN_UNIT =
	"(?:(?:a model in |(?:all )?models in )?(?:this unit|its unit|(?:this model|the bearer)'s unit)|this model|the bearer)(?!'s)";

/** How many rolls a rule such as "re-roll one hit roll" is about. */
const COUNTS: Record<string, number> = {
	one: 1,
	"a single": 1,
	two: 2,
	three: 3,
};
const COUNT = `(?:up to )?(?:${Object.keys(COUNTS).join("|")}|\\d)`;
/** One of the rolls in "re-roll one hit roll, one wound roll or one saving throw". */
const LIMITED_ROLL = `${COUNT} (?:(?:hit|wound|damage|advance|charge) rolls?|saving throws?)`;

/** What comes between the things that attacks can ignore modifiers to. */
const IGNORED_SEPARATOR = "(?:,|;| ?\\/| and\\/or| and| or)(?: to)? ?";
const IGNORED_CHARACTERISTIC =
	"(?:ballistic skill|weapon skill|strength|armour penetration|damage)";
/** What attacks can ignore modifiers to, with or without saying again that it's about modifiers. */
const IGNORED = [
	"(?:(?:any or all |all )?modifiers to )?",
	"(?:the |its |that (?:attack|model)'s (?:or that weapon's )?|(?:this|your) unit's )?",
	`(?:${[
		"(?:hit|wound) rolls?",
		`${IGNORED_CHARACTERISTIC}(?:${IGNORED_SEPARATOR}${IGNORED_CHARACTERISTIC})* characteristics?`,
		"(?:[bw]s|m)\\b",
		// Those of a unit are the ones of its models, and the skills of their weapons.
		"(?:profile )?characteristics",
		"any roll or test made for it(?: \\(excluding modifiers to saving throws\\))?",
	].join("|")})`,
	"(?: of (?:that (?:attack|weapon)|(?:weapons equipped by )?its models))?",
].join("");
/** The modifiers that attacks ignore, by the words for what they change. */
const IGNORED_MODIFIERS = [
	[/\bhit roll|\bany roll\b/, "ignoreHitModifiers"],
	[/ skill\b|\b[bw]s\b|\bits characteristics\b/, "ignoreSkillModifiers"],
	[/\bwound roll|\bany roll\b/, "ignoreWoundModifiers"],
	[/\bstrength\b/, "ignoreStrengthModifiers"],
	[/\barmour penetration\b/, "ignoreApModifiers"],
	[/\bdamage\b/, "ignoreDamageModifiers"],
] as const;

export const EFFECTS: Phrase<Effect[]>[] = [
	{
		// "re-roll one hit roll and you can re-roll one wound roll", or "re-roll one hit roll, one wound roll or one
		// damage roll", which is one re-roll for any of them
		pattern: new RegExp(
			`re-roll ${COUNT} (?:hit|wound|damage) rolls?(?:(?:,? and|,? or|,) (?:you can )?(?:re-roll )?${LIMITED_ROLL})*`,
			"g",
		),
		read: ([text = ""]) => readLimitedRolls("limitedReroll", text),
	},
	{
		// "once per phase, you can change the result of one hit roll, one wound roll or one damage roll made for this model
		// to an unmodified 6", which works in every activation
		pattern: new RegExp(
			`(?:once per (?:phase|turn), you can )?change (?:the result of )?(${COUNT} (?:hit|wound|damage) rolls?(?:(?:,? or|,) ${LIMITED_ROLL})*) (made for ${OWN_UNIT}) to an unmodified 6`,
			"g",
		),
		read: ([, rolls = ""]) => readLimitedRolls("changeToSix", rolls),
		subject: 2,
	},
	{
		// "re-roll hit rolls of 1", "re-roll wound rolls of 1 and 2", "add 1 to the hit roll", "-1 to hit rolls and wound
		// rolls"
		pattern:
			/(re-roll|\+1 to|add 1 to|-1 to|subtract 1 from) (?:a |the )?(hit|wound|damage) rolls?( o[fr] 1(?: and 2|-2)?)?(?: and (?:a |the )?(hit|wound) rolls?( of 1(?: and 2|-2)?)?)?/g,
		read: ([, verb = "", first = "", firstLimit, second, secondLimit]) => [
			...readRoll(verb, first, firstLimit),
			...readRoll(verb, second, secondLimit),
		],
	},
	{
		// "+1 S and AP"
		pattern: new RegExp(`([+-]\\d+) ${CHARACTERISTIC_LIST}`, "g"),
		read: ([, value = "", names = ""]) =>
			readCharacteristics(names, Number(value)),
	},
	{
		// "+1 OC and Ld", "5+ Ld", "+6" R", "add 2" to the Move characteristic", "a Move characteristic of 7"" or "Deep
		// Strike", which don't change a fight, but can come before something in the same list that does
		pattern:
			/(?:[+-]\d+"?|\d+["+]?) (?:oc|ld|m|r)\b(?:(?:, | and )(?:oc|ld|m|r)\b)*|add \d+" to the (?:move|range) characteristic|increase the range characteristic of (?:such|those) weapons by \d+"|an? move characteristic of \d+"|\b(?:deep strike|fights first|infiltrators|lone operative|scouts \d+")/g,
		read: () => [],
	},
	{
		// "+1 W", which isn't among the characteristics above because "wounds" means other things too
		pattern: /([+-]\d+) w\b/g,
		read: ([, value = ""]) => [{ type: "wounds", value: Number(value) }],
	},
	{
		// "the bearer has the stealth ability" or "this unit has stealth", like the core ability of the same name, but
		// not "one stealth, ghostkeel or commander shadowsun unit"
		pattern:
			/(?<=(?:^|\b(?:has|have|gains?|and):? ))(?:the )?stealth(?: abilit(?:y|ies))?\b(?! drones?| battlesuits?| projectors?)/g,
		read: () => [{ type: "stealth", when: { attack: "ranged" } }],
	},
	{
		// "add 1 to the attacks characteristic of", "subtract 1 from the damage characteristic", or "add 3 to the
		// strength and add 1 to the attacks characteristics"
		pattern: new RegExp(
			`(add|subtract) (\\d) (?:to|from) the ${CHARACTERISTIC_LIST}(?: characteristics?|(?= and add \\d to the [a-z ]+ characteristics))`,
			"g",
		),
		read: ([, verb = "", value = "", names = ""]) =>
			readCharacteristics(names, Number(value) * (verb === "add" ? 1 : -1)),
	},
	{
		// "add 1 to the wounds characteristic of the bearer", but not "1-8 wounds remaining"
		pattern: /(add|subtract) (\d) (?:to|from) the wounds characteristic/g,
		read: ([, verb = "", value = ""]) => [
			{ type: "wounds", value: Number(value) * (verb === "add" ? 1 : -1) },
		],
	},
	{
		// "improve the armour penetration characteristic of that attack by 1", "improve the strength characteristic of
		// this unit's melee weapons by 1"
		pattern: new RegExp(
			`(improve|worsen) the ${CHARACTERISTIC_LIST}(?: characteristics?)?(?: of (?:that attack|such an attack|those attacks|those weapons|([a-z' ]*?weapons (?:equipped by|in) [a-z' ]+?|(?:this unit|this model|the bearer)'?s (?:melee |ranged )?weapons)))? by (\\d)`,
			"g",
		),
		read: ([, verb = "", names = "", , value = ""]) =>
			readCharacteristics(names, Number(value) * (verb === "improve" ? 1 : -1)),
		subject: 3,
	},
	{
		// "ranged weapons equipped by models in this unit have a ballistic skill characteristic of 3+", or "the bearer's
		// ranged weapons have …"
		pattern: new RegExp(
			`((?:ranged |melee )?weapons equipped by ${OWN_UNIT}|(?:this unit|this model|the bearer)'s (?:ranged |melee )?weapons) ha(?:ve|s) an? (ballistic|weapon) skill characteristic of (\\d)\\+`,
			"g",
		),
		read: ([, , skill, value]) => [
			{
				type: "newSkill",
				value: Number(value),
				when: { attack: skill === "ballistic" ? "ranged" : "melee" },
			},
		],
		subject: 1,
	},
	{
		// "improve the save characteristic of models in this unit by 1 (this cannot improve a model's save to better than
		// 3+)"
		pattern: new RegExp(
			`(improve|worsen) the save characteristic (of ${OWN_UNIT}) by (\\d)(?: \\(this cannot improve a model's save to better than (\\d)\\+\\))?`,
			"g",
		),
		read: ([, verb = "", , value = "", best]) => [
			{
				type: "save",
				value: Number(value) * (verb === "improve" ? 1 : -1),
				...(best && { best: Number(best) }),
			},
		],
		subject: 2,
	},
	{
		// "improve the weapon skill characteristic of models in this unit by 1", which is the one of their weapons
		pattern: new RegExp(
			`(improve|worsen) the ${CHARACTERISTIC_LIST} characteristics? (of ${OWN_UNIT}) by (\\d)`,
			"g",
		),
		read: ([, verb = "", names = "", , value = ""]) =>
			readCharacteristics(names, Number(value) * (verb === "improve" ? 1 : -1)),
		subject: 3,
	},
	{
		// "2+ Sv", "a Save characteristic of 3+" or "a 3+ Save characteristic"
		pattern:
			/(?:an? )?(?:(\d)\+ (?:sv\b|save characteristic)|save characteristic of (\d)\+)/g,
		read: ([, first, second]) => [
			{ type: "newSave", value: Number(first ?? second) },
		],
	},
	{
		// "+1 to save rolls", "add 1 to any armour saving throw made against that attack"
		pattern:
			/(?:\+|add )(\d) to (?:save rolls?|any armour saving throws? made against that attack)/g,
		read: ([, value]) => [{ type: "save", value: Number(value) }],
	},
	{
		// "models in this unit have the benefit of cover", but not "if this model has the benefit of cover"
		pattern:
			/(?<!\bcannot have |\bif [^,]*)the benefit of cover(?: against that attack)?/g,
		read: () => [{ type: "cover", when: { attack: "ranged" } }],
	},
	{
		// What rewordForOwnUnit() makes of "that enemy unit cannot have the benefit of cover"
		pattern:
			/the targets of (this unit's ranged attacks) cannot have the benefit of cover/g,
		read: () => [{ type: "noCover", when: { attack: "ranged" } }],
		subject: 1,
	},
	{
		// "melee weapons equipped by models in this unit have an Attacks characteristic of 3", but not "an attack with a
		// Damage characteristic of 1"
		pattern:
			/(?<=\b(?:have|has|and) )an? (attacks|damage) characteristic of (\d+)/g,
		read: ([, name, value]) => [
			{
				type: name === "attacks" ? "newAttacks" : "newDamage",
				value: Number(value),
			},
		],
	},
	{
		// "the bearer's melee weapons have an armour penetration characteristic of -2", "that attack has an armour
		// penetration characteristic of -3"
		pattern:
			/(?<=\b(?:have|has) )an? armour penetration characteristic of -(\d)/g,
		read: ([, value]) => [{ type: "newAp", value: Number(value) }],
	},
	{
		pattern: /change the damage characteristic of that attack to 1/g,
		read: () => [{ type: "newDamage", value: 1 }],
	},
	{
		// "change the attacks characteristic of torrent weapons equipped by models in this unit to 6"
		pattern: new RegExp(
			`change the (attacks|damage) characteristic (of (?:${WEAPON_KIND} )?(?:ranged |melee )?weapons equipped by ${OWN_UNIT}) to (\\d+)`,
			"g",
		),
		read: ([, name, , value]) => [
			{
				type: name === "attacks" ? "newAttacks" : "newDamage",
				value: Number(value),
			},
		],
		subject: 2,
	},
	{
		pattern: /halve the damage characteristic/g,
		read: () => [{ type: "halfDamage" }],
	},
	{
		// "twice per battle, after an attack has been allocated to this model, you can change the damage
		// characteristic of that attack to 0", or after a saving throw is failed, which can be the first one. Players
		// choose such an attack once they've rolled its save. Only Devastating Wounds have none, but like those of any
		// attack that's allocated, their damage can be changed.
		pattern:
			/(?:\b(once|twice) per (?:battle|turn|phase), )?(?:((?:after|when|the first time)\b.*?),? )?(?:you (?:can )?)?change the damage characteristic(?: of that attack)? to 0/g,
		read: ([, times, when = ""]) => [
			{
				type: /the first time/.test(when)
					? "zeroFirstUnsavedDamage"
					: /\ballocated\b/.test(when)
						? "zeroDamage"
						: "zeroUnsavedDamage",
				value: times === "twice" ? 2 : 1,
			},
		],
		subject: 2,
	},
	{
		// Critical wounds of weapons with [devastating wounds] inflict mortal wounds.
		pattern:
			/(?:the )?feel no pain (\d)\+(?: ability)?(?: against (mortal wounds|psychic attacks)(?:(?: and|,) (?:against )?(mortal wounds|psychic attacks))?(?: and critical wounds caused by attacks with the \[devastating wounds\] ability)?)?/g,
		read: ([, roll = "", ...against]) => readFeelNoPain(Number(roll), against),
	},
	{
		pattern:
			/(?:an? |the )?(\d)\+ (?:invulnerable save|insv)(?: against (ranged|melee) attacks)?/g,
		read: ([, roll = "", attack]) => [
			{
				type: "invulnerable",
				value: Number(roll),
				...(attack && { when: { attack: attack as Condition["attack"] } }),
			},
		],
	},
	{
		// "each time an invulnerable saving throw is made for a model in this unit, re-roll a saving throw of 1"
		pattern: new RegExp(
			`(?:each time )?an invulnerable saving throw is (made for ${OWN_UNIT}), (?:you can )?re-roll a saving throw of 1`,
			"g",
		),
		read: () => [{ type: "rerollInvulnerableSaves", value: "ones" }],
		subject: 1,
	},
	{
		// "ranged attacks that target this unit fail on an unmodified hit roll of 1-3"
		pattern: /fail on an? unmodified hit roll of 1-(\d)/g,
		read: ([, value]) => [{ type: "lowestHit", value: Number(value) + 1 }],
	},
	{
		// "each successful hit roll scores a critical hit"
		pattern:
			/(?:a|an|any|each|every) successful (?:unmodified )?(hit|wound) roll (?:made for (?:this model|the bearer)'s attacks )?(?:scores|is) a critical (?:hit|wound)/g,
		read: ([, roll]) => [
			{ type: roll === "hit" ? "onlyCriticalHits" : "onlyCriticalWounds" },
		],
	},
	{
		// "snap shooting attacks hit on unmodified hit rolls of 5+, or unmodified hit rolls of 4+ instead if …"
		pattern: /(?:hit on )?unmodified hit rolls of (\d)\+/g,
		read: ([, value]) => [{ type: "snapHits", value: Number(value) }],
	},
	{
		pattern: /re-roll:? rolls to determine the a of a weapon/g,
		read: () => [{ type: "rerollAttacks", value: "failed" }],
	},
	{
		// "this unit has +1 to hazard rolls made for its plasma incinerator weapons"
		pattern: /\+1 to hazard rolls(?: made for)?/g,
		read: () => [{ type: "hazardRoll", value: 1 }],
	},
	{
		pattern: /re-roll hazard rolls/g,
		read: () => [{ type: "rerollHazards" }],
	},
	{
		pattern: /-(\d) to the target's t\b/g,
		read: ([, value]) => [{ type: "targetToughness", value: -Number(value) }],
	},
	{
		pattern:
			/(?:an? )?(?:successful |unmodifi?ed )*(hit|wound) rolls? of (\d)\+ scores? a critical (?:hit|wound)/g,
		read: ([, roll = "", value = ""]) => readCritical(roll, value),
	},
	{
		pattern:
			/a critical (hit|wound) is scored on an unmodified (?:hit|wound) roll of (\d)\+(?:,? instead of only a 6)?/g,
		read: ([, roll = "", value = ""]) => readCritical(roll, value),
	},
	{
		// "do not have [BLAST]"
		pattern: /\bdo(?:es)? not have (?:the )?\[([^\]]+)\](?: ability)?/g,
		read: ([, text = ""]) => {
			const keyword = parseKeyword(text);
			return keyword && isSimulated(keyword)
				? [{ type: "lostKeyword", value: keyword.name }]
				: [];
		},
	},
	{
		pattern: /\bdo(?:es)? not suffer the penalty for being engaged/g,
		read: () => [{ type: "noEngagedPenalty", when: { attack: "ranged" } }],
	},
	{
		pattern: /\btarget units that it's engaged with/g,
		read: () => [{ type: "engagedBlast", when: { attack: "ranged" } }],
	},
	{
		// "[SUSTAINED HITS 1]", "the [LETHAL HITS] ability", but not "attacks that had the [PSYCHIC] ability", "benefit
		// from [RAPID FIRE]", "(excluding [TORRENT] attacks)" or "this unit's [MELTA]/[TORRENT] weapons"
		pattern:
			/(?<!\b(?:had|with|from|excluding) (?:the )?)(?:the )?\[([^\]]+)\](?!(?:\/\[[^\]]+\])* (?:(?:ranged|melee) )?(?:weapons?|attacks?)\b)(?: abilit(?:y|ies))?/g,
		read: ([, keyword = ""]) =>
			isSimulated(parseKeyword(keyword))
				? [{ type: "keyword", value: keyword.trim().toUpperCase() }]
				: [],
	},
	{
		// "ignore any or all modifiers to the hit roll", "ignore modifiers to bs and ws, hit rolls and wound rolls", "ignore
		// any or all modifiers to that attack's ballistic skill characteristic and/or to the hit roll"
		pattern: new RegExp(
			`ignore ${IGNORED}(?:${IGNORED_SEPARATOR}${IGNORED})*`,
			"g",
		),
		read: ([text = ""]) =>
			IGNORED_MODIFIERS.flatMap(([pattern, type]) =>
				pattern.test(text) ? { type } : [],
			),
	},
];

/** A datasheet's own characteristics and keywords, which some of its rules refer to. */
export interface Characteristics {
	/** Of its models, if they all have the same. */
	wounds?: number;
	/** Of its weapons, if they all have the same. */
	attacks?: number;
	strength?: number;
	/** In upper case. */
	keywords?: string[];
}

/**
 * Phrases that give a characteristic a new value, such as "the bearer has a Wounds characteristic of 4". They're
 * read as the difference that they make to the datasheet's own characteristic, or not at all if it isn't known.
 */
export function getReplacements(own: Characteristics): Phrase<Effect[]>[] {
	/** The difference to the datasheet's own characteristic, if it's known and there is one. */
	const change = (
		type: "wounds" | "attacks" | "strength",
		base: number | undefined,
		getDifference: (base: number) => number,
	): Effect[] => {
		const value = base === undefined ? 0 : getDifference(base);
		return value === 0 ? [] : [{ type, value }];
	};

	return [
		{
			// "the bearer has a wounds characteristic of 4"
			pattern: /an? wounds characteristic of (\d+)/g,
			read: ([, value]) =>
				change("wounds", own.wounds, (base) => Number(value) - base),
		},
		{
			pattern: /triple the attacks and strength characteristics/g,
			read: () => [
				...change("attacks", own.attacks, (base) => 2 * base),
				...change("strength", own.strength, (base) => 2 * base),
			],
		},
	];
}

export const CONDITIONS: Phrase<Condition>[] = [
	{
		pattern: /,? on a critical wound\b/g,
		read: () => ({ criticalWound: true }),
	},
	{
		pattern:
			/,? ?if the strength characteristic of that attack is greater than (?:the toughness characteristic of (?:this unit|this model|the bearer's unit|the bearer|that unit)|this (?:unit|model)'s toughness characteristic)|with an? s greater than this (?:unit|model)'s t/g,
		read: () => ({ stronger: true }),
	},
	{
		pattern: new RegExp(
			`if (?:${OWN_UNIT}|it|that unit) made a charge move this turn|in a turn in which (?:${OWN_UNIT}|it) made a charge move|each time (?:${OWN_UNIT}|this model's unit) (?:makes|ends) a charge move, until the end of the turn`,
			"g",
		),
		read: () => ({ situation: "charged" }),
	},
	{
		pattern: new RegExp(
			`(?:if|provided) (?:${OWN_UNIT}|it|that unit) remained stationary this turn|(?:each time|in your movement phase, if) ${OWN_UNIT} remains stationary, until the (?:end of the turn|start of your next movement phase)`,
			"g",
		),
		read: () => ({ situation: "stationary" }),
	},
	{
		pattern:
			/(?:that targets? |while targeting )?(?:a unit |an enemy unit |units )?within half range/g,
		read: () => ({ situation: "halfRange" }),
	},
	{
		pattern: new RegExp(
			`(?:that targets? (?:a |an )?(?:enemy )?units?,? \\(?excluding|\\(excluding attacks that target) (?:units that can )?${TARGET_KEYWORDS}(?: units?)?\\)?`,
			"g",
		),
		read: ([, names = ""]) => ({ target: `NON-${toKeywords(names)}` }),
	},
	{
		pattern: new RegExp(
			`that targets? (?:a |an )?(?:enemy )?(?:non- ?${TARGET_KEYWORDS} units?|units? that cannot (fly))`,
			"g",
		),
		read: ([, names, fly]) => ({
			target: `NON-${toKeywords(names ?? fly ?? "")}`,
		}),
	},
	{
		pattern: new RegExp(
			`(?:that targets?|if that attack targets|if (?:that|the) target(?: of (?:that|the) attack)? is) (?:a |an )?(?:enemy )?(?:${TARGET_KEYWORDS}(?: units?| models?)?|units? that can (fly))`,
			"g",
		),
		read: ([, names, fly]) => ({ target: toKeywords(names ?? fly ?? "") }),
	},
	{
		pattern: /with an? (ranged|melee) weapon/g,
		read: ([, attack]) => ({ attack: attack as Condition["attack"] }),
	},
	{
		// "(of ranged) psychic weapons equipped by the bearer", "with the [psychic] ability"
		pattern:
			/(?:\bof )?(?:\b(ranged|melee) )?\bpsychic (?=weapons equipped by)|,? with (?:an? )?psychic weapons?\b|,? with the \[psychic\] ability/g,
		read: ([, attack]) => ({
			psychic: true,
			...(attack && { attack: attack as Condition["attack"] }),
		}),
	},
	{
		pattern: / \(excluding \[?psychic\]? attacks\)/g,
		read: () => ({ psychic: false }),
	},
	{
		// "each time an attack with an unmodified damage characteristic of 1 is allocated to", "against attacks with …"
		pattern:
			/(?: against attacks)? with an? (?:unmodified )?damage characteristic of (\d)/g,
		read: ([, value]) => ({ damage: Number(value) }),
	},
	{
		// "if that enemy model is a monster or vehicle", "and that enemy model is not a monster or vehicle"
		pattern: new RegExp(
			`\\b(?:if|and) that enemy model is (not )?an? ${TARGET_KEYWORDS}`,
			"g",
		),
		read: ([, not, names = ""]) => ({
			target: `${not ? "NON-" : ""}${toKeywords(names)}`,
		}),
	},
	{
		// "weapons equipped by models in this unit (excluding [one shot] weapons)", "ranged attacks (excluding [blast]
		// attacks)"
		pattern:
			/ \(excluding (?:\[([a-z -]+)\]|(blast|devastating wounds|extra attacks|indirect fire)) (?:weapons|attacks)\)/g,
		read: ([, first, second = ""]) => ({
			weapon: `NON-${(first ?? second).toUpperCase()}`,
		}),
	},
	{
		// "of Torrent weapons equipped by models in this unit", "this unit's [TORRENT] weapons", "this unit's [BLAST]
		// ranged attacks"
		pattern: new RegExp(
			`(?:\\bof )?\\b${WEAPON_KINDS} (?=weapons equipped by)|(?<='s )(?:(ranged|melee) )?${WEAPON_KINDS} (?:(ranged|melee) )?(?=weapons|attacks)`,
			"g",
		),
		read: ([, first, before, second, after]) => {
			const attack = before ?? after;
			return {
				weapon: (first ?? second ?? "")
					.replace(/[[\]]/g, "")
					.replace(/ ?\/ ?/g, "/")
					.toUpperCase(),
				...(attack && { attack: attack as Condition["attack"] }),
			};
		},
	},
	{
		// "when resolving its attacks" says nothing more, but would otherwise be read as whose attacks they are
		pattern:
			/,? ?(?:when|while) resolving (?:those|its|their|this (?:unit|model)'s) attacks/g,
		read: () => ({}),
	},
	{ pattern: /in your shooting phase/g, read: () => ({ attack: "ranged" }) },
	{ pattern: /in the fight phase/g, read: () => ({ attack: "melee" }) },
];

export const SUBJECTS: Phrase<Subject>[] = [
	{
		// "each time a ranged attack targets this unit", "each time a model makes a ranged attack that targets the
		// bearer's unit"
		pattern: new RegExp(
			`(?:each time |when |after )?(?:a model makes )?an? (melee |ranged )?(psychic )?attack[| ]* (?:that targets|targets|is allocated to|has been allocated to|is made against) ${OWN_UNIT}`,
			"g",
		),
		read: ([text, attack, psychic]) => ({
			...readSubject("defence", text, attack),
			...(psychic && { psychic: true }),
		}),
	},
	{
		pattern: new RegExp(
			`(?:the first time |each time |when |after )?a saving throw is failed for ${OWN_UNIT}`,
			"g",
		),
		read: ([text]) => readSubject("defence", text),
	},
	{
		pattern: new RegExp(
			`(melee |ranged )?(psychic )?attacks (?:that target |allocated to |targeting |made against )${OWN_UNIT}`,
			"g",
		),
		read: ([text, attack, psychic]) => ({
			...readSubject("defence", text, attack),
			...(psychic && { psychic: true }),
		}),
	},
	{
		pattern: new RegExp(
			`(?:each time |when )?(?:${OWN_UNIT}|\\bit) makes an? (melee |ranged )?(psychic )?attack`,
			"g",
		),
		read: ([text, attack, psychic]) => ({
			...readSubject("attack", text, attack),
			...(psychic && { psychic: true }),
		}),
	},
	{
		// "each time a model in this unit targets that enemy unit with a ranged attack"
		pattern: new RegExp(
			`(?:each time |when )?${OWN_UNIT} targets (?:that|an?|the) (?:enemy )?unit with an? (melee |ranged )?attack`,
			"g",
		),
		read: ([text, attack]) => readSubject("attack", text, attack),
	},
	{
		// "this unit's melee attacks", "the bearer's unit's snap shooting attacks"
		pattern:
			/(?:this unit|this model|the bearer(?:'s unit)?)(?:'s)? [|]?(?:(melee |ranged )|snap shooting )?attacks/g,
		read: ([text, attack]) => readSubject("attack", text, attack),
	},
	{
		// "of melee weapons (excluding [extra attacks] weapons) equipped by the bearer"
		pattern: new RegExp(
			`(?:of )?(?:(melee |ranged )|${BOTH_WEAPONS})?weapons[|]? equipped by ${OWN_UNIT}`,
			"g",
		),
		read: ([text, attack]) => readSubject("attack", text, attack),
	},
	{
		// "melee weapons in the bearer's unit have the [lethal hits] ability"
		pattern: new RegExp(
			`(?:(melee |ranged )|${BOTH_WEAPONS})?weapons (?:in|of) ${OWN_UNIT}`,
			"g",
		),
		read: ([text, attack]) => readSubject("attack", text, attack),
	},
	{
		// "melee attacks made by this unit have [twin-linked]"
		pattern: new RegExp(`(melee |ranged )?attacks made by ${OWN_UNIT}`, "g"),
		read: ([text, attack]) => readSubject("attack", text, attack),
	},
	{
		// "you can re-roll one hit roll or one saving throw made for the bearer"
		pattern: new RegExp(`(?<=[|] )made for ${OWN_UNIT}`, "g"),
		read: ([text]) => readSubject("attack", text),
	},
	{
		// "add 1 to the attacks characteristic of the bearer's melee weapons"
		pattern: new RegExp(
			`(?:of )?(?:this unit|this model|the bearer)'?s [|]?(?:(melee |ranged )|${BOTH_WEAPONS})?weapons`,
			"g",
		),
		read: ([text, attack]) => readSubject("attack", text, attack),
	},
	{
		// "add 1 to the toughness characteristic of models in this unit"
		pattern: new RegExp(`(?<=[|] )of ${OWN_UNIT}`, "g"),
		read: ([text]) => readSubject("attack", text),
	},
	{
		pattern: new RegExp(
			`(?:^|, |: |and )${OWN_UNIT}:? (?:have|has|can):?(?= [|]|$)`,
			"g",
		),
		read: ([text]) => readSubject("attack", text),
	},
	{
		// "this unit more than 12" from that enemy unit has stealth", which leaves the distance as a circumstance
		pattern: new RegExp(
			`(?:^|, |: |and )${OWN_UNIT}(?= (?:more than|within) \\d+" (?:of|from) [a-z' ]+? (?:have|has|can):? [|])`,
			"g",
		),
		read: ([text]) => readSubject("attack", text),
	},
	{
		// "each time this model is selected to shoot or fight", which is about the attacks that it makes then, and "when
		// this unit is selected to attack", which is about both
		pattern: new RegExp(
			`(?:each time|when) ${OWN_UNIT} (?:is selected to )?(shoots?|fights?|attacks?)(?: or (?:selected to )?fights?)?\\b`,
			"g",
		),
		read: ([text = "", action = ""]) =>
			readSubject(
				"attack",
				text,
				/ or /.test(text) || action.startsWith("attack")
					? undefined
					: action.startsWith("shoot")
						? "ranged"
						: "melee",
			),
	},
];

/** Reads every phrase it knows and returns the rest of the text. */
export function readPhrases<T>(text: string, phrases: Phrase<T>[]) {
	const found: T[] = [];
	let rest = text;
	for (const { pattern, read, subject } of phrases) {
		for (const match of rest.matchAll(pattern)) found.push(read(match));
		rest = rest.replace(pattern, (...match: string[]) => {
			const kept = subject ? match[subject] : undefined;
			return kept ? `| ${kept} |` : "|";
		});
	}
	return { found, rest };
}

function readSubject(
	side: Subject["side"],
	text = "",
	attack?: string,
): Subject {
	return {
		side,
		attack,
		single: /\b(?:this model|the bearer)(?!'s unit)/.test(text),
	};
}

const LONGER =
	/\buntil the (?:start of your next|end of (?:the (?:turn|battle)|your|the next))\b/i;

/** The attacks of the phase that a rule is used in, unless it's used in both or neither. */
export function readPhase(sentence: string): AttackType | undefined {
	const isRanged = /\bshooting phase\b|\bselected to shoot\b/i.test(sentence);
	const isMelee = /\bfight phase\b|\bselected to fight\b|\bor fight\b/i.test(
		sentence,
	);
	if (isRanged === isMelee) return undefined;
	return isRanged ? "ranged" : "melee";
}

/** Like readPhase, but rules that last longer than the phase that they're used in aren't only about its attacks. */
export function readOnlyPhase(description: string): AttackType | undefined {
	return LONGER.test(description) ? undefined : readPhase(description);
}

/** @param limit The rolls that can be re-rolled, as in "of 1" or "of 1 and 2", if not all of them. */
function readRoll(verb: string, roll = "", limit = ""): Effect[] {
	if (!roll) return [];

	if (verb === "re-roll") {
		const value: Reroll = limit.includes("2")
			? "onesAndTwos"
			: limit
				? "ones"
				: "failed";
		if (roll === "hit") return [{ type: "rerollHits", value }];
		if (roll === "wound") return [{ type: "rerollWounds", value }];
		return [{ type: "rerollDamage", value }];
	}

	const value = verb.startsWith("-") || verb.startsWith("subtract") ? -1 : 1;
	if (roll === "hit") return [{ type: "hitRoll", value }];
	if (roll === "wound") return [{ type: "woundRoll", value }];
	return [{ type: "damage", value }];
}

/**
 * Reads "re-roll one hit roll and one wound roll" as a re-roll for each, and "re-roll one hit roll or one wound
 * roll" as one for either. Other rolls in the list, such as charge rolls, are left out.
 * @param type What the rule does to those rolls.
 */
function readLimitedRolls(type: LimitedChange, text: string): Effect[] {
	const items = [
		...text.matchAll(
			/(?:up to )?(one|a single|two|three|\d) (?:(hit|wound|damage) roll|saving throw)/g,
		),
	].map(([, count = "", roll = "save"]) => ({
		value: COUNTS[count] ?? Number(count),
		roll: roll as LimitedRoll,
	}));
	const [first] = items;
	if (!first) return [];

	if (/\bor\b/.test(text)) {
		// Saves are for the other side of a fight, where the unit has the rule for them instead.
		const rolls = [...new Set(items.map(({ roll }) => roll))];
		return [
			rolls.filter((roll) => roll !== "save"),
			rolls.filter((roll) => roll === "save"),
		].flatMap((rolls): Effect[] =>
			rolls.length > 0 ? [{ type, value: first.value, rolls }] : [],
		);
	}
	return items.map(({ value, roll }) => ({ type, value, rolls: [roll] }));
}

function readCritical(roll: string, value: string): Effect[] {
	const type = roll === "hit" ? "criticalHits" : "criticalWounds";
	return [{ type, value: Number(value) }];
}

function readCharacteristics(names: string, value: number): Effect[] {
	const listed = names.split(/, | and /).map((name) => name.trim());
	const types = listed.map(
		(name) => CHARACTERISTICS[name as keyof typeof CHARACTERISTICS],
	);
	// Ballistic Skill and Weapon Skill are the same characteristic for a weapon, of one type of weapon.
	const skills = new Set(
		listed.flatMap((name) => SKILLS[name as keyof typeof SKILLS] ?? []),
	);
	const [attack] = skills.size === 1 ? skills : [];
	return [...new Set(types)].flatMap((type) => {
		if (!type) return [];
		if (type === "skill" && attack) return [{ type, value, when: { attack } }];
		return [{ type, value }];
	});
}

function readFeelNoPain(
	value: number,
	against: (string | undefined)[],
): Effect[] {
	const limits = against.filter(Boolean);
	if (limits.length === 0) return [{ type: "feelNoPain", value }];

	return limits.map((limit) =>
		limit === "mortal wounds"
			? { type: "mortalFeelNoPain", value }
			: { type: "feelNoPain", value, when: { psychic: true } },
	);
}

/** Turns "monsters and vehicles" into "MONSTER/VEHICLE". */
function toKeywords(names: string): string {
	return names
		.split(/, | and | or | of | ?\/ ?/)
		.map((name) => name.trim().replace(/s$/i, "").toUpperCase())
		.join("/");
}
