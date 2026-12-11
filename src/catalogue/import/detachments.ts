import type {
	Detachment,
	Enhancement,
	KeywordGrant,
	UnitAbility,
	UnitKeywords,
} from "../types";
import { readAbility } from "./abilities";
import type { Row } from "./tables";
import { toPlainText } from "./text";

/** A word of a keyword, which starts with a capital letter or a number, as in "Adeptus", "ADEPTUS" or "1st". */
const WORD = "(?:\\p{Lu}|\\d+\\p{L})[\\p{L}\\p{N}'’%-]*";
/** A keyword, such as "Adeptus Astartes Vehicle", "Avatar of Khaine" or "Blades for Hire". */
const NAME = `${WORD}(?: (?:of the|of|the|for|OF THE|OF|THE|FOR) ${WORD}| ${WORD})*`;
/** One or more keywords, as in "Wraithblades, Wraithguard or Wraithlord". */
const LIST = `${NAME}(?:(?:,? or |,? and |, | ?/ ?)${NAME})*`;
const NAMES = `(?<names>${LIST})`;
const EXCLUDING = "(?: ?\\(excluding (?<excluded>[^)]*)\\))?";
const NOUN = "(units?|models?)(['’]s?)?";

/**
 * The units of the army that a rule is about, such as "friendly ADEPTUS CUSTODES units", "each time an ASTRA
 * MILITARUM model from your army" or "SHADOW LEGION TZEENTCH units only", which the rule then calls "that unit".
 * The groups are what's before the keywords, the keywords, the noun, its possessive and what's excluded.
 */
const UNITS = [
	// Friendly units that are "within 6" of" or "visible to" the ones that a rule is about are other units. After
	// "friendly", a word in lower case is a keyword too, as in "friendly grav-assault units".
	new RegExp(
		`(?<!(?:\\d+" of|\\bvisible to)(?: an?| one| one or more)? )(\\b(?:an? |one )?[Ff]riendly )(?<names>${LIST}|\\p{Ll}[\\p{L}'’-]*) ${NOUN}${EXCLUDING}`,
		"gu",
	),
	new RegExp(
		`(\\b(?:an? |one )?(?:a model in an? )?)${NAMES} ${NOUN} from your army${EXCLUDING}`,
		"gu",
	),
	new RegExp(`(^)${NAMES} ${NOUN} only${EXCLUDING}`, "gu"),
	new RegExp(`(\\b(?:an? |one )?)()${NOUN} from your army${EXCLUDING}`, "gu"),
];

/**
 * "Gain the SOUL FORGE keyword" or "have KILLER" at the end of a sentence about some units, but not "can select one
 * unit to gain the CHARACTER keyword", or "have Stealth", which is an ability.
 */
const GRANT = new RegExp(
	`(?<!\\bto )\\b(?:gains?|have|has) (?:the )?(?:(?<named>${NAME}) keyword|(?<keyword>\\p{Lu}[\\p{Lu}\\d'’-]*(?: [\\p{Lu}\\d'’-]+)*)) ?\\.?$`,
	"u",
);
/** Words that make what follows a choice of the player's. */
const CHOICE =
	/\bone of the following\b|\bcan use this (?:ability|enhancement)\b/i;

/** "While a NECRONS CHARACTER model is leading this unit" is about the units that such a leader leads. */
const LEADER = new RegExp(
	`\\b([Ww])hile an? ${NAMES} (?:model|unit)${EXCLUDING} is leading (?:this|a) unit`,
	"gu",
);

/**
 * Mentions of units, in a rule that goes on to call the last one "that unit": an enemy unit, or this unit, which the
 * rule can also call "your unit", as stratagems do. Models such as the bearer aren't units that it can call so.
 */
const MENTIONS =
	/\b(?:(?<enemy>enemy(?: [\p{Lu}\d][\p{L}\d'’-]*)* units?|units? from your opponent['’]s army)|(?<that>[Tt]hat model['’]s unit|[Tt]hat (?:unit|model))|(?<your>[Yy]our (?:unit|model))|this unit|the bearer['’]s unit)\b/gu;
/** A unit can't target itself, so the unit that this unit's attacks target is an enemy unit. */
const TARGETED = /\bmakes? an? (?:melee |ranged )?attacks? that targets? $/;

/**
 * Reads the detachments of the regular game, which leaves out those of Boarding Actions, with their rules and
 * the enhancements that change a fight.
 */
export function importDetachments(
	rows: Row[],
	armies: Map<string, string>,
	rules: Row[] = [],
	enhancements: Row[] = [],
): Detachment[] {
	return rows.flatMap((row) => {
		const army = armies.get(row.faction_id ?? "");
		if (!row.id || !army || row.type) return [];

		const own = (other: Row) => other.detachment_id === row.id;
		const ownRules = rules.filter(own).map((rule) => ({
			name: toPlainText(rule.name ?? ""),
			description: toPlainText(rule.description ?? ""),
		}));
		const grants = ownRules.flatMap(({ description }) =>
			readKeywordGrants(description),
		);
		return {
			id: row.id,
			name: toPlainText(row.name ?? ""),
			army,
			abilities: ownRules.flatMap(({ name, description }) =>
				readArmyRule(name, description),
			),
			enhancements: enhancements.filter(own).flatMap(readEnhancement),
			...(grants.length > 0 && { grants }),
		};
	});
}

/**
 * Reads a rule of an army, which is about the units with some keywords. Each sentence is about the units that the
 * last one named, and is read as if those were this unit.
 */
export function readArmyRule(name: string, description: string): UnitAbility[] {
	// Sentences before the first that names units, such as "select one of the following abilities", are about them.
	const parts: { units?: UnitKeywords; text: string }[] = [];
	for (const sentence of splitSentences(description)) {
		const found = findUnits(sentence);
		const last = parts.at(-1);
		if (last && !(found && last.units)) {
			last.text += ` ${sentence}`;
			last.units ??= found;
		} else {
			parts.push({ units: found, text: sentence });
		}
	}
	// Once the rule offers a choice, what it says about other units is part of that choice too.
	let isChoice = false;
	return parts.flatMap(({ units, text }) => {
		const abilities = readAbility(name, toThisUnit(text)).map((ability) => ({
			...ability,
			...(isChoice && { optional: true }),
			...units,
		}));
		isChoice ||= CHOICE.test(text);
		return abilities;
	});
}

/**
 * Reads the keywords that a rule gives to units with other keywords, as in "HERETIC ASTARTES VEHICLE units from your
 * army gain the SOUL FORGE keyword" or "friendly KELERMORPH/LOCUS models have KILLER".
 */
export function readKeywordGrants(description: string): KeywordGrant[] {
	return splitSentences(description).flatMap((sentence) => {
		const units = findUnits(sentence);
		const { named, keyword = named } = GRANT.exec(sentence)?.groups ?? {};
		return units?.keywords && keyword
			? { keyword: keyword.toUpperCase(), ...units }
			: [];
	});
}

/**
 * Splits a rule into sentences, as well as at colons, which start lists. "A NECRONS model (excluding MONSTER models)
 * from your army" is read like "a NECRONS model from your army (excluding MONSTER models)", and the headings of
 * boxes, such as "KEYWORDS", are left out.
 */
function splitSentences(description: string): string[] {
	return description
		.replace(/ ?(\(excluding [^)]*\)) (from your army)/g, " $2 $1")
		.replace(/\bKEYWORDS (?=\p{Lu})/gu, "")
		.split(/(?<=[.:;]) +/);
}

/**
 * Reads an enhancement that changes a fight, which can be limited to models or units with some keywords. Like the
 * rules of an army, what it does to friendly units with some keywords is for those of the bearer's unit.
 */
function readEnhancement(row: Row): Enhancement | [] {
	const name = toPlainText(row.name ?? "").replace(/ \(Aura\)$/i, "");
	const text = toPlainText(row.description ?? "");
	const [first = "", ...rest] = text.split(/(?<=\.) +/);
	const bearer = readBearer(first);
	const abilities = readArmyRule(name, bearer ? rest.join(" ") : text);
	if (!row.id || abilities.length === 0) return [];

	return {
		id: row.id,
		name,
		cost: Number.parseInt(row.cost ?? "", 10) || 0,
		...(row.upgrade === "true" && { upgrade: true }),
		...bearer,
		abilities,
	};
}

/**
 * Reads the first sentence of an enhancement if it says which models can have it, as in "ADEPTUS CUSTODES model
 * (excluding TERMINATOR models) only", "Astra Militarum officer model only" or "Big Mek with Shokk Attack Gun model
 * only". What the model is equipped with is left out.
 */
function readBearer(sentence: string): UnitKeywords | undefined {
	const excluded = /\(excluding ([^)]*)\)/.exec(sentence)?.[1];
	const names = /^([^.]+?)(?: with [^.]+?)? only\.?$/u
		.exec(sentence.replace(/ ?\(excluding [^)]*\)/, ""))?.[1]
		?.replace(/ (?:units?|models?)$/i, "");
	return names === undefined ? undefined : readKeywords(names, excluded);
}

/**
 * The units that a sentence is about, if it names any. Friendly units come first, because rules such as "the first
 * time a DESTROYER CULT unit from your army destroys a unit, add 2 to the Strength of weapons equipped by friendly
 * NECRONS models" are about them.
 */
function findUnits(sentence: string): UnitKeywords | undefined {
	for (const pattern of [LEADER, ...UNITS]) {
		const [match] = sentence.matchAll(pattern);
		if (match) return readKeywords(match.groups?.names, match.groups?.excluded);
	}
	return undefined;
}

/** An aura of the bearer of an enhancement always reaches the bearer's own unit. */
const BEARER_AURA =
	/\b[Ww]hile this unit is within \d+" of the bearer(?:'s unit)?,? /g;

/**
 * Calls the units that a sentence is about "this unit", so that it reads like a rule of a datasheet, and so is "that
 * unit" unless it's an enemy unit.
 */
function toThisUnit(sentence: string): string {
	const named = UNITS.reduce(
		(text, pattern) =>
			text.replace(
				pattern,
				(_, before: string, _names, noun: string, possessive?: string) => {
					if (possessive) return "this unit's";
					if (/a model in/.test(before)) return "a model in this unit";
					if (noun === "model") return "a model in this unit";
					return noun === "models" ? "models in this unit" : "this unit";
				},
			),
		sentence.replace(LEADER, "$1hile this model is leading a unit"),
	);
	let isEnemy = false;
	return named
		.replace(MENTIONS, (mention: string, ...rest) => {
			const offset: number = rest.at(-3);
			const { enemy, that, your }: Record<string, string | undefined> =
				rest.at(-1);
			if (that) {
				isEnemy ||= TARGETED.test(named.slice(0, offset));
				if (isEnemy) return mention;
				return mention.startsWith("T") ? "This unit" : "this unit";
			}
			isEnemy = Boolean(enemy);
			if (your) return mention.startsWith("Y") ? "This unit" : "this unit";
			return mention;
		})
		.replace(BEARER_AURA, "");
}

/** Reads keywords such as "Adeptus Custodes Infantry or Mounted", and those that are excluded. */
function readKeywords(names = "", excluded = ""): UnitKeywords {
	const keywords = splitKeywords(names);
	const without = splitKeywords(
		excluded.replace(/\b(?:units?|models?)\b/gi, ""),
	);
	return {
		...(keywords.length > 0 && { keywords }),
		...(without.length > 0 && { excluded: without }),
	};
}

function splitKeywords(text: string): string[] {
	return text
		.split(/,? or |,? and |, | ?\/ ?/)
		.map((name) =>
			name
				.replace(/^\d+(?=\p{L})|%/gu, "")
				.trim()
				.toUpperCase(),
		)
		.filter(Boolean);
}
