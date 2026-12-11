import type {
	Condition,
	Effect,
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

/** Weapons of both types, which aren't limited to one. */
const BOTH_WEAPONS = "(?:ranged and melee|melee and ranged) ";

const OWN_UNIT =
	"(?:this unit|this model|the bearer(?:'s unit)?|its unit|models in (?:this|the bearer's) unit|a model in (?:this|the bearer's) unit)(?!'s)";

/** How many rolls "re-roll one hit roll" is about. */
const COUNTS: Record<string, number> = {
	one: 1,
	"a single": 1,
	two: 2,
	three: 3,
};
const COUNT = `(?:up to )?(?:${Object.keys(COUNTS).join("|")}|\\d)`;
/** One of the rolls in "re-roll one hit roll, one wound roll or one saving throw". */
const LIMITED_ROLL = `${COUNT} (?:(?:hit|wound|damage|advance|charge) rolls?|saving throws?)`;

export const EFFECTS: Phrase<Effect[]>[] = [
	{
		// "re-roll one hit roll and you can re-roll one wound roll", or "re-roll one hit roll, one wound roll or one
		// damage roll", which is one re-roll for any of them
		pattern: new RegExp(
			`re-roll ${COUNT} (?:hit|wound|damage) rolls?(?:(?:,? and|,? or|,) (?:you can )?(?:re-roll )?${LIMITED_ROLL})*`,
			"g",
		),
		read: ([text = ""]) => readLimitedRerolls(text),
	},
	{
		// "re-roll hit rolls of 1", "add 1 to the hit roll", "-1 to hit rolls and wound rolls"
		pattern:
			/(re-roll|\+1 to|add 1 to|-1 to|subtract 1 from) (?:a |the )?(hit|wound|damage) rolls?( o[fr] 1)?(?: and (?:a |the )?(hit|wound) rolls?( of 1)?)?/g,
		read: ([, verb = "", first = "", firstOnes, second, secondOnes]) => [
			...readRoll(verb, first, Boolean(firstOnes)),
			...readRoll(verb, second, Boolean(secondOnes)),
		],
	},
	{
		// "+1 S and AP"
		pattern: new RegExp(`([+-]\\d) ${CHARACTERISTIC_LIST}`, "g"),
		read: ([, value = "", names = ""]) =>
			readCharacteristics(names, Number(value)),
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
		read: () => [{ type: "cover", when: { attack: "ranged" } }],
	},
	{
		// "add 1 to the attacks characteristic of", "subtract 1 from the damage characteristic"
		pattern: new RegExp(
			`(add|subtract) (\\d) (?:to|from) the ${CHARACTERISTIC_LIST} characteristics?`,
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
			`(improve|worsen) the ${CHARACTERISTIC_LIST} characteristics? of (?:that attack|such an attack|those attacks|those weapons|([a-z' ]*?weapons equipped by [a-z' ]+?|(?:this unit|this model|the bearer)'?s (?:melee |ranged )?weapons)) by (\\d)`,
			"g",
		),
		read: ([, verb = "", names = "", , value = ""]) =>
			readCharacteristics(names, Number(value) * (verb === "improve" ? 1 : -1)),
		subject: 3,
	},
	{
		pattern: /halve the damage characteristic/g,
		read: () => [{ type: "halfDamage" }],
	},
	{
		// "twice per battle, after an attack has been allocated to this model, you can change the damage
		// characteristic of that attack to 0", or after a saving throw is failed, which can be the first one. Players
		// choose such an attack once they've rolled its save.
		pattern:
			/(?:\b(once|twice) per (?:battle|turn|phase), )?(?:((?:after|when|the first time)\b.*?),? )?(?:you (?:can )?)?change the damage characteristic(?: of that attack)? to 0/g,
		read: ([, times, when = ""]) => [
			{
				type: /the first time/.test(when)
					? "zeroFirstUnsavedDamage"
					: "zeroUnsavedDamage",
				value: times === "twice" ? 2 : 1,
			},
		],
		subject: 2,
	},
	{
		pattern:
			/(?:the )?feel no pain (\d)\+(?: ability)?(?: against (mortal wounds|psychic attacks)(?: and (?:against )?(mortal wounds|psychic attacks))?)?/g,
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
		// "[SUSTAINED HITS 1]", "the [LETHAL HITS] ability", but not "attacks that had the [PSYCHIC] ability"
		pattern:
			/(?<!had )(?<!had the )(?:the )?\[([^\]]+)\](?: abilit(?:y|ies))?/g,
		read: ([, keyword = ""]) =>
			isSimulated(parseKeyword(keyword))
				? [{ type: "keyword", value: keyword.trim().toUpperCase() }]
				: [],
	},
	{
		pattern:
			/ignore (?:any or all )?modifiers to (?:the )?(?:hit rolls?|(?:ballistic|weapon) skill[a-z ]*?characteristics?)(?: and (?:any or all )?(?:modifiers to )?(?:the )?(?:hit rolls?|(?:ballistic|weapon) skill characteristics?))*(?: of that weapon)?/g,
		read: ([text = ""]) => [
			...(text.includes("hit roll")
				? [{ type: "ignoreHitModifiers" } as const]
				: []),
			...(text.includes("skill")
				? [{ type: "ignoreSkillModifiers" } as const]
				: []),
		],
	},
];

/** A datasheet's own characteristics and keywords, which some of its rules refer to. */
export interface Characteristics {
	/** Of its models, if they all have the same. */
	wounds?: number;
	save?: number;
	/** Of its weapons, by their type, if all of that type have the same. */
	skill?: Partial<Record<AttackType, number>>;
	/** Stored as a positive number, like in a weapon's profile. */
	ap?: Partial<Record<AttackType, number>>;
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
		type: "wounds" | "save" | "skill" | "ap",
		base: number | undefined,
		getDifference: (base: number) => number,
		attack?: AttackType,
	): Effect[] => {
		const value = base === undefined ? 0 : getDifference(base);
		return value === 0
			? []
			: [{ type, value, ...(attack && { when: { attack } }) }];
	};

	return [
		{
			// "the bearer has a wounds characteristic of 4"
			pattern: /an? wounds characteristic of (\d+)/g,
			read: ([, value]) =>
				change("wounds", own.wounds, (base) => Number(value) - base),
		},
		{
			// "the bearer has a 3+ save characteristic", "a save characteristic of 3+"
			pattern:
				/an? (?:(\d)\+ save characteristic|save characteristic of (\d)\+)/g,
			read: ([, first, second]) =>
				change("save", own.save, (base) => base - Number(first ?? second)),
		},
		{
			// "the bearer's ranged weapons have a ballistic skill characteristic of 3+"
			pattern:
				/((?:this unit|this model|the bearer)'s (?:ranged |melee )?weapons) (?:have|has) an? (ballistic|weapon) skill characteristic of (\d)\+/g,
			read: ([, , skill, value]) => {
				const attack = skill === "ballistic" ? "ranged" : "melee";
				const base = own.skill?.[attack];
				return change("skill", base, (base) => base - Number(value), attack);
			},
			subject: 1,
		},
		{
			// "the bearer's melee weapons have an armour penetration characteristic of -2"
			pattern:
				/((?:this unit|this model|the bearer)'s (ranged |melee )?weapons) (?:have|has) an? armour penetration characteristic of -(\d)/g,
			read: ([, , type, value]) => {
				const attack = type?.trim() as AttackType | undefined;
				const { ranged, melee } = own.ap ?? {};
				// Weapons of both types only count if they have the same.
				const base = attack
					? own.ap?.[attack]
					: ranged === melee
						? ranged
						: undefined;
				return change("ap", base, (base) => Number(value) - base, attack);
			},
			subject: 1,
		},
	];
}

export const CONDITIONS: Phrase<Condition>[] = [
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
		pattern: /\bpsychic (?=weapons equipped by)|,? with an? psychic weapon\b/g,
		read: () => ({ psychic: true }),
	},
	{
		// "when resolving its attacks" says nothing more, but would otherwise be read as whose attacks they are
		pattern: /,? ?(?:when|while) resolving (?:those|its|their) attacks/g,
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
			`(?:each time |when |after )?(?:a model makes )?an? (melee |ranged )?attack (?:that targets|targets|is allocated to|has been allocated to) ${OWN_UNIT}`,
			"g",
		),
		read: ([text, attack]) => readSubject("defence", text, attack),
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
			`(melee |ranged )?attacks (?:that target |allocated to |targeting )${OWN_UNIT}`,
			"g",
		),
		read: ([text, attack]) => readSubject("defence", text, attack),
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
		pattern:
			/(?:this unit|this model|the bearer(?:'s unit)?|its)(?:'s)? (melee |ranged )?attacks/g,
		read: ([text, attack]) => readSubject("attack", text, attack),
	},
	{
		pattern: new RegExp(
			`(?:of )?(?:(melee |ranged )|${BOTH_WEAPONS})?weapons equipped by ${OWN_UNIT}`,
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
		// "add 1 to the attacks characteristic of the bearer's melee weapons"
		pattern: new RegExp(
			`(?:of )?(?:this unit|this model|the bearer)'?s (?:(melee |ranged )|${BOTH_WEAPONS})?weapons`,
			"g",
		),
		read: ([text = "", attack]) => ({
			...readSubject("attack", text, attack),
			single: !text.includes("this unit"),
		}),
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
	return { side, attack, single: /this model|the bearer(?!'s)/.test(text) };
}

function readRoll(verb: string, roll = "", onlyOnes = false): Effect[] {
	if (!roll) return [];

	if (verb === "re-roll") {
		const value: Reroll = onlyOnes ? "ones" : "failed";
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
 * roll" as one for either. Other rolls in the list, such as saving throws, are left out.
 */
function readLimitedRerolls(text: string): Effect[] {
	const items = [
		...text.matchAll(
			/(?:up to )?(one|a single|two|three|\d) (hit|wound|damage) roll/g,
		),
	].map(([, count = "", roll = ""]) => ({
		value: COUNTS[count] ?? Number(count),
		roll: roll as LimitedRoll,
	}));
	const [first] = items;
	if (!first) return [];

	if (/\bor\b/.test(text)) {
		const rolls = [...new Set(items.map(({ roll }) => roll))];
		return [{ type: "limitedReroll", value: first.value, rolls }];
	}
	return items.map(({ value, roll }) => ({
		type: "limitedReroll",
		value,
		rolls: [roll],
	}));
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
		.map((name) => name.replace(/s$/, "").toUpperCase())
		.join("/");
}
