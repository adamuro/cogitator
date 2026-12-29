import type {
	ArmyRule,
	Detachment,
	Enhancement,
	KeywordGrant,
	UnitAbility,
	UnitKeywords,
} from "../types";
import { IF_ACTIVE, ONE_OF, readChoices } from "./abilities";
import {
	EXCLUDING,
	isModels,
	LIST,
	NAME,
	NAMES,
	NOUN,
	readKeywords,
	splitKeywords,
} from "./keywords";
import { readMortalWoundsAbility } from "./mortal-wounds";
import { addAttack, markWeapons, type WeaponNames } from "./named-weapons";
import type { Row } from "./tables";
import { toPlainText, toRuleName } from "./text";

/**
 * The units of the army that a rule is about, such as "friendly ADEPTUS CUSTODES units", "each time an ASTRA
 * MILITARUM model from your army" or "SHADOW LEGION TZEENTCH units only", which the rule then calls "that unit".
 * The groups are what's before the keywords, the keywords, the noun, its possessive and what's excluded.
 */
const UNITS = [
	// "Each time a model in the selected TYRANIDS unit", which can come after another unit in the same sentence.
	new RegExp(`(\\bthe selected )${NAMES} ${NOUN}`, "gu"),
	// Friendly units that are "within 6" of" or "visible to" the ones that a rule is about are other units, and so is
	// the one that "is your WARLORD". After "friendly", a word in lower case is a keyword too, as in "friendly
	// grav-assault units".
	new RegExp(
		`(?<!(?:\\d+" of|\\bvisible to)(?: an?| one| one or more)? )(\\b(?:an? |one )?[Ff]riendly )(?<names>${LIST}|\\p{Ll}[\\p{L}'’-]*) ${NOUN}(?! is your WARLORD)${EXCLUDING}`,
		"gu",
	),
	new RegExp(
		`(\\b(?:an? |one )?(?:a model in an? )?)${NAMES} ${NOUN} from your army${EXCLUDING}`,
		"gu",
	),
	new RegExp(`(^)${NAMES} ${NOUN} only${EXCLUDING}`, "gu"),
	new RegExp(`(\\b(?:an? |one )?)()${NOUN} from your army${EXCLUDING}`, "gu"),
	// What a rule says about the characters of a unit that it has already named.
	new RegExp(
		`(\\b[Ii]f that CHARACTER model is an? )${NAMES}, that ${NOUN}`,
		"gu",
	),
];

/**
 * Only some of the models of a unit that the rule has named, as in "that unit's CHARACTER models' attacks", "a KABAL
 * model in this unit" or "weapons equipped by PENITENT models in that unit".
 */
const SOME_MODELS = [
	new RegExp(`(\\b[Tt]h(?:at|is) unit['’]s )${NAMES} models['’] `, "gu"),
	// "Each model in this unit" names no keywords, and "non- CHARACTER models in that unit" are all of the others.
	new RegExp(
		`(\\b(?<!\\bnon- )(?:an? )?)(?!(?:An?|All|Any|Each|Every|No|One|The) )${NAMES} (models? in th(?:at|is) unit)\\b`,
		"gu",
	),
];

/**
 * "Gain the SOUL FORGE keyword", "gain the SHADOW LEGION and UNDIVIDED keywords" or "have KILLER" at the end of a
 * sentence about some units, but not "can select one unit to gain the CHARACTER keyword", or "have Stealth", which is
 * an ability.
 */
const GRANT = new RegExp(
	`(?<!\\bto )\\b(?:gains?|have|has) (?:the )?(?:(?<named>${NAME}(?: and ${NAME})?) keywords?|(?<keyword>\\p{Lu}[\\p{Lu}\\d'’-]*(?: [\\p{Lu}\\d'’-]+)*)) ?\\.?$`,
	"u",
);
/** A keyword of a list, as in "friendly TERMAGANTS units have: BATTLELINE. ENDLESS MULTITUDE." */
const GRANTED = /^(?<keyword>\p{Lu}[\p{Lu}\d'’-]*(?: [\p{Lu}\d'’-]+)*)\.$/u;
/**
 * "You can select up to 2 TRYGON models from your army. The selected units gain the CHARACTER keyword", so that those
 * units can have enhancements.
 */
const SELECTED = new RegExp(
	`\\bselect (?:one or more|up to \\d+|\\p{Ll}+) ${NAMES} (?<noun>units?|models?) from your army(?: to gain|\\. (?:The selected units gain|Until the end of the battle, those units have)) the (?<keyword>CHARACTER) keyword`,
	"u",
);
/** "You must select one for that unit: KHORNE. TZEENTCH, NURGLE, SLAANESH", unless it has one of these keywords. */
const MARKS = new RegExp(
	`\\bselect an? ${NAMES} unit to include in your army, if that unit is not an? (?<excluded>${NAME}) and does not already have one of the following keywords, you must select one for that unit[^:]*: (?<marks>[\\p{Lu} .,]+)\\. (?=\\p{Lu}\\p{Ll})`,
	"u",
);
/** "You cannot select the KHORNE keyword for a Psyker unit." */
const UNMARKABLE = new RegExp(
	`\\b[Yy]ou cannot select the (?<mark>${NAME}) keyword for an? (?<excluded>${NAME}) unit\\b`,
	"gu",
);
/** What each mark does, as in "UNITS THAT GAINED [LETHAL HITS] KHORNE: Each time … TZEENTCH: Each time …". */
const GAINED =
	/\bUNITS THAT GAINED (\[[^\]]+\]) (.+?)(?= UNITS THAT GAINED| RESTRICTIONS|$)/g;
/** "The Conqueror Imperative and Protector Imperative are both active for the bearer's unit." */
const ALL_ACTIVE =
	/\bthe [a-z ,]+ (?:doctrine|imperative) are (?:both )?active for (?:this|the bearer['’]s) unit\b[^.]*\./i;
/**
 * Enhancements that let a unit use every alternative of its army's rule, as in "the Conqueror Imperative and Protector
 * Imperative are both active for the bearer's unit" or "every Blessing of Khorne is active for this unit".
 */
const UNLIMITED =
	/\bimperative are both active for\b|\bevery [^.]{1,40} is active for this unit\b/i;
/** Enhancements that any unit with a keyword can have, as in "It can be given up to one Corsair Enhancement". */
const FOR_UNITS =
	/\beach time you add an? .+? unit to your army, it can be given up to one\b/i;
/** Words that make what follows a choice of the player's. */
const CHOICE =
	/\bone of the following\b|\bcan use this (?:ability|enhancement)\b/i;

/** "This unit has the Dark Pacts army rule", or "BLOOD LEGIONS units gain the Blessings of Khorne ability". */
const GAINS =
	/\b(?:has|have|gains?) the (?<rule>[^.,]+?) (?:army rule|ability)\b/;
/**
 * "HERETIC ASTARTES models from your army lose the Dark Pacts ability", or "each time a unit gains a weapon ability as
 * the result of a Dark Pact, …", after which the detachment's rule says what units do with those.
 */
const LOSES =
	/\bmodels from your army lose the (?<lost>[^.]+?) ability\.|\bas the result of an? (?<included>\p{Lu}\p{Ll}+(?: \p{Lu}\p{Ll}+)*)\b/u;

/** "While a NECRONS CHARACTER model is leading this unit" is about the units that such a leader leads. */
const LEADER = new RegExp(
	`\\b([Ww])hile an? ${NAMES} (?<noun>model|unit)${EXCLUDING} is leading (?:this|a) unit`,
	"gu",
);

/**
 * Mentions of units, in a rule that goes on to call the last one "that unit": an enemy unit, or this unit, which the
 * rule can also call "your unit", as stratagems do. Models such as the bearer aren't units that it can call so.
 */
const MENTIONS =
	/\b(?:(?<enemy>enemy(?: [\p{Lu}\d][\p{L}\d'’-]*)* units?|units? from your opponent['’]s army)|(?<that>[Tt]hat model['’]s unit|[Tt]hat (?:unit|model))|(?<your>[Yy]our (?:unit|model))|this unit|the bearer['’]s unit)\b/gu;
/** "That ADEPTUS MECHANICUS unit's ranged attacks", which says again what the unit is. */
const THAT_UNIT = new RegExp(`\\b([Tt]hat) ${NAMES} (units?|models?)\\b`, "gu");
/** A unit can't target itself, so the unit that this unit's attacks target is an enemy unit. */
const TARGETED = /\bmakes? an? (?:melee |ranged )?attacks? that targets? $/;

/**
 * Reads the detachments of the regular game, which leaves out those of Boarding Actions, with their rules and
 * the enhancements that change a fight.
 * @param armyRules The rules of every army, which some detachments give to more units.
 * @param weapons The names of every weapon, which enhancements can be about.
 */
export function importDetachments(
	rows: Row<"Detachments">[],
	armies: Map<string, string>,
	rules: Row<"Detachment_abilities">[] = [],
	enhancements: Row<"Enhancements">[] = [],
	armyRules: ArmyRule[] = [],
	weapons: WeaponNames = new Map(),
): Detachment[] {
	return rows.flatMap((row) => {
		const army = armies.get(row.faction_id ?? "");
		if (!row.id || !army || row.type) return [];

		const own = (other: { detachment_id?: string }) =>
			other.detachment_id === row.id;
		const ownRules = rules.filter(own).map((rule) => ({
			name: toPlainText(rule.name ?? ""),
			description: toPlainText(rule.description ?? ""),
		}));
		const grants = ownRules.flatMap(({ description }) =>
			readKeywordGrants(description),
		);
		const isForUnits = ownRules.some(({ description }) =>
			FOR_UNITS.test(description),
		);
		const activated = ownRules
			.filter(({ description }) => IF_ACTIVE.test(description))
			.map(({ description }) => activateAll(description))
			.join(" ");
		const gains = ownRules.flatMap(({ description }) =>
			readGainedRules(description, armyRules),
		);
		const loses = ownRules.flatMap(({ description }) => {
			const { lost, included } = LOSES.exec(description)?.groups ?? {};
			return lost ?? (included ? `${included}s` : []);
		});
		return {
			id: row.id,
			name: toPlainText(row.name ?? ""),
			army,
			abilities: ownRules.flatMap(({ name, description }) => [
				...readArmyRule(name, description),
				...readInflicted(name, description).map((ability) => ({
					...ability,
					...findUnits(description),
				})),
			]),
			enhancements: enhancements
				.filter(own)
				.flatMap((enhancement) =>
					readEnhancement(enhancement, isForUnits, activated, weapons),
				),
			...(grants.length > 0 && { grants }),
			...(gains.length > 0 && { gains }),
			...(loses.length > 0 && { loses }),
		};
	});
}

/** What a rule does for a unit for which every doctrine or imperative is active, rather than only one. */
function activateAll(description: string): string {
	// The name of an ability, as in "Furor Tactics: If the devastator doctrine is active", is a sentence of its own.
	return description.replace(
		new RegExp(`(?:(\\p{Lu}\\p{Ll}+):? )?${IF_ACTIVE.source}`, "gu"),
		(_, name?: string) => (name ? `${name}. ` : ""),
	);
}

/**
 * Reads a rule of an army, which is about the units with some keywords. Each sentence is about the units that the
 * last one named, and is read as if those were this unit.
 */
export function readArmyRule(name: string, description: string): UnitAbility[] {
	const text = OTHER_WORDS.reduce(
		(text, [pattern, known]) => text.replace(pattern, known),
		description,
	);
	const marks = readMarks(text);
	const parts = splitByUnits(
		marks.length > 0 ? rewriteMarks(text, marks) : text,
	);
	// Once the rule offers a choice, what it says about other units is part of that choice too.
	let isChoice = false;
	let isOneOf = marks.length > 0;
	const abilities = parts.flatMap(({ units, text }) => {
		const { some, rest } = findSomeModels(text, units);
		const found = readChoices(name, toThisUnit(rest)).map(
			({ ability: { leading, ...ability }, alternative }): UnitAbility => ({
				...ability,
				// What a leader does for some models of its unit, such as "Rubricae models in that unit", is theirs.
				...(leading && !some && { leading }),
				...((isChoice || isOneOf) && { optional: true }),
				...((alternative || isOneOf) && { alternative: true }),
				...(some ?? units),
			}),
		);
		isChoice ||= CHOICE.test(text);
		isOneOf ||= ONE_OF.test(text);
		return found;
	});

	// Some rules do the same thing in two circumstances, such as within 12" or, for a price, 18".
	const different = abilities.filter(
		(ability, index) =>
			index ===
			abilities.findIndex(
				(other) => JSON.stringify(other) === JSON.stringify(ability),
			),
	);
	const isChoiceOfOne =
		different.filter(({ alternative }) => alternative).length > 1;
	return isChoiceOfOne
		? different
		: different.map(({ alternative: _, ...ability }) => ability);
}

/** Splits a rule into parts that are each about the units that their first sentence names, if the rule names any. */
export function splitByUnits(
	description: string,
): { units?: UnitKeywords; text: string }[] {
	const parts: { units?: UnitKeywords; text: string }[] = [];
	for (const sentence of splitSentences(description)) {
		const found = findUnits(sentence);
		const last = parts.at(-1);
		// Sentences before the first that names units, such as "select one of the following abilities", are about them.
		if (last && !(found && last.units)) {
			last.text += ` ${sentence}`;
			last.units ??= found;
		} else {
			parts.push({ units: found, text: sentence });
		}
	}
	return parts;
}

/**
 * Reads the keywords that a rule gives to units with other keywords, as in "HERETIC ASTARTES VEHICLE units from your
 * army gain the SOUL FORGE keyword" or "friendly KELERMORPH/LOCUS models have KILLER".
 */
export function readKeywordGrants(description: string): KeywordGrant[] {
	const grants: KeywordGrant[] = [];
	/** The units that a list of keywords is for, if the last sentence was the start of one. */
	let listed: UnitKeywords | undefined;
	for (const sentence of splitSentences(description)) {
		const item = listed && GRANTED.exec(sentence)?.groups?.keyword;
		if (listed && item) {
			grants.push({ keyword: item, ...listed });
			continue;
		}

		const units = findUnits(sentence);
		const { named, keyword = named } = GRANT.exec(sentence)?.groups ?? {};
		if (units?.keywords && keyword) {
			for (const name of keyword.toUpperCase().split(" AND ")) {
				grants.push({ keyword: name, ...units });
			}
		}
		listed = units?.keywords && / have:$/.test(sentence) ? units : undefined;
	}

	const {
		names,
		noun = "",
		keyword,
	} = SELECTED.exec(description)?.groups ?? {};
	if (keyword) {
		const units = readKeywords(names, "", isModels(noun));
		grants.push({ keyword, ...units, selected: true });
	}
	for (const { keyword, names, unmarked, excluded } of readMarks(description)) {
		const without = [unmarked, keyword, ...excluded].join("/");
		grants.push({ keyword, ...readKeywords(names, without), selected: true });
	}
	return grants;
}

/** Reads which units a detachment gives the rule of an army to, such as Dark Pacts to units of the Shadow Legion. */
function readGainedRules(
	description: string,
	armyRules: ArmyRule[],
): NonNullable<Detachment["gains"]> {
	let units: UnitKeywords | undefined;
	return splitSentences(description).flatMap((sentence) => {
		units = findUnits(sentence) ?? units;
		const name = GAINS.exec(sentence)?.groups?.rule;
		const rule = armyRules.find(
			(other) => other.name === toRuleName(name ?? ""),
		);
		return rule && units?.keywords ? { ...rule, ...units } : [];
	});
}

/** A keyword such as "KHORNE" that the player selects for units, each of which only has one. */
interface Mark {
	keyword: string;
	/** The units that have marks. */
	names: string;
	/** Those that only have a mark if it's on their datasheet. */
	unmarked: string;
	/** Those that can't have this one, because they have another, or because the rule says so. */
	excluded: string[];
}

function readMarks(description: string): Mark[] {
	const {
		names = "",
		excluded: unmarked = "",
		marks = "",
	} = MARKS.exec(description)?.groups ?? {};
	const all = splitKeywords(marks.replace(/\. /g, ", "));
	const restrictions = [...description.matchAll(UNMARKABLE)];
	return all.map((keyword) => ({
		keyword,
		names,
		unmarked,
		excluded: [
			...all.filter((other) => other !== keyword),
			...restrictions
				.filter(({ groups }) => groups?.mark === keyword)
				.flatMap(({ groups }) => splitKeywords(groups?.excluded ?? "")),
		],
	}));
}

/**
 * What a rule about marks does, after how they're selected. Says which units each part is for, and that they have the
 * ability that they gained too, which is all that units get if their mark does nothing more for it.
 */
function rewriteMarks(description: string, marks: Mark[]): string {
	const gains = [...description.matchAll(GAINED)];
	const texts = gains.map(([, gained, list = ""]) =>
		marks.reduce(
			(text, { keyword, names, excluded }) =>
				text.replace(
					`${keyword}: `,
					`${names} units from your army (excluding ${excluded.join("/")} units): This unit's attacks have ${gained}. `,
				),
			list,
		),
	);
	const others = gains.flatMap(([, gained, list = ""]) => {
		const names = marks.flatMap(({ names, keyword }) =>
			list.includes(`${keyword}: `) ? [] : `${names} ${keyword}`,
		);
		return names.length > 0
			? `${names.join("/")} units from your army: This unit's attacks have ${gained}.`
			: [];
	});
	return [...texts, ...others].join(" ");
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
 * @param isForUnits Whether the detachment gives its enhancements to units that aren't characters too.
 * @param activated What its rules do for a unit for which every doctrine or imperative is active.
 */
function readEnhancement(
	row: Row<"Enhancements">,
	isForUnits: boolean,
	activated: string,
	weapons: WeaponNames,
): Enhancement | [] {
	const name = toPlainText(row.name ?? "").replace(
		/ \((?:Aura|one per army)\)$/i,
		"",
	);
	const description = toPlainText(row.description ?? "");
	const isUnlimited = UNLIMITED.test(description);
	const text = description
		.replace(/\bthe bearers\b/gi, "the bearer's")
		.replace(/\b(the bearer's) pistols\b/gi, "$1 [CLOSE-QUARTERS] weapons")
		// "Each time you roll to determine the number of attacks made with a flamer equipped by a model in that unit, you
		// can re-roll the result, and each time you make a Damage roll for a model equipped with a fusion gun in that unit,
		// you can re-roll the result"
		.replace(
			/\beach time you roll to determine the number of attacks made with an? ([a-z ]+ equipped by )a model (in that unit), you can re-roll the result\b/gi,
			"$1models $2 can re-roll rolls to determine the A of a weapon",
		)
		.replace(
			/\beach time you make a (Damage roll) for a model equipped with an? ([a-z ]+) (in that unit), you can re-roll the result\b/gi,
			"$2 equipped by models $3 can re-roll $1s",
		)
		// "Select one melee weapon equipped by the bearer; add 1 to the Attacks characteristic of that weapon": a model only
		// fights with one of them.
		.replace(
			/\bat the start of the battle, select one melee weapon equipped by the bearer; (.*)$/i,
			(_, rest: string) =>
				rest.replace(/\bthat weapon\b/g, "the bearer's melee weapons"),
		)
		// The Chaos Spawn of the only army with an enhancement for them have both words as one keyword.
		.replace(/^Spawn unit only\b/i, "Chaos Spawn unit only")
		.replace(ALL_ACTIVE, () => activated);
	const [first = "", ...rest] = text.split(/(?<=\.) +/);
	const bearer = readBearer(first);
	const isUpgrade = row.upgrade === "true" || (isForUnits && !bearer?.models);
	const rules = bearer ? rest.join(" ") : text;
	const abilities = [
		...readArmyRule(name, markWeapons(rules, weapons)).map((ability) =>
			addAttack(ability, weapons),
		),
		...readInflicted(name, rules),
	];
	if (!row.id || (abilities.length === 0 && !isUnlimited)) return [];

	return {
		id: row.id,
		name,
		cost: Number.parseInt(row.cost ?? "", 10) || 0,
		...(isUpgrade && { upgrade: true }),
		...(isUnlimited && { unlimited: true }),
		...bearer,
		abilities,
	};
}

/** Reads the mortal wounds that a rule inflicts, as an ability with the whole name of the rule. */
function readInflicted(name: string, description: string): UnitAbility[] {
	const ability = readMortalWoundsAbility(name, description);
	return ability ? [{ ...ability, name }] : [];
}

/**
 * Reads the first sentence of an enhancement if it says which models can have it, as in "ADEPTUS CUSTODES model
 * (excluding TERMINATOR models) only", "Big Mek with Shokk Attack Gun model only" or "HERETIC ASTARTES model with the
 * Deep Strike ability only", which leaves out what comes after the models.
 */
export function readBearer(sentence: string): UnitKeywords | undefined {
	const excluded = /\(excluding ([^)]*)\)/.exec(sentence)?.[1];
	// "Kroot Flesh Shaper only" is about the model too.
	const { names, noun = "model" } =
		/^(?:friendly )?(?<names>[^.]+?)(?: (?<noun>units?|models?)(?: (?:equipped )?with [^.]+)?)? only\.?$/iu.exec(
			sentence.replace(/ ?\(excluding [^)]*\)/, ""),
		)?.groups ?? {};
	return names === undefined
		? undefined
		: readKeywords(names, excluded, isModels(noun));
}

/**
 * Finds out whether a rule about some units is only for some of their models, such as "that unit's CHARACTER models".
 * Returns those, if so, and the text without their keywords.
 */
export function findSomeModels(
	text: string,
	units?: UnitKeywords,
): { some?: UnitKeywords; rest: string } {
	const names = SOME_MODELS.flatMap((pattern) =>
		[...text.matchAll(pattern)].flatMap(({ groups }) =>
			splitKeywords(groups?.names ?? ""),
		),
	);
	if (names.length === 0) return { rest: text };

	const all = units?.keywords ?? [];
	const keywords = names.flatMap((name) => {
		const having = all.filter((other) => ` ${other} `.includes(` ${name} `));
		if (having.length > 0) return having;
		return all.length > 0 ? all.map((other) => `${other} ${name}`) : name;
	});
	const [possessive, inUnit] = SOME_MODELS as [RegExp, RegExp];
	return {
		some: { ...units, keywords: [...new Set(keywords)], models: true },
		rest: text.replace(possessive, "$1").replace(inUnit, "$1$3"),
	};
}

/**
 * The units that a sentence is about, if it names any. Friendly units come first, because rules such as "the first
 * time a DESTROYER CULT unit from your army destroys a unit, add 2 to the Strength of weapons equipped by friendly
 * NECRONS models" are about them.
 */
function findUnits(sentence: string): UnitKeywords | undefined {
	for (const pattern of [LEADER, ...UNITS]) {
		const [match] = sentence.matchAll(pattern);
		if (!match) continue;
		const { names, excluded, noun = "" } = match.groups ?? {};
		// The leader of a unit is a model, even when the rule calls it a unit.
		return readKeywords(names, excluded, pattern === LEADER || isModels(noun));
	}
	return undefined;
}

/** Other words for what the reader knows, in the rules of detachments. */
const OTHER_WORDS: [pattern: RegExp, known: string][] = [
	[/\bthat disembarking unit\b/g, "that unit"],
	// "Each time a TYRANIDS model with this Hyper-adaptation makes an attack"
	[/\b(model) with this Hyper-adaptation\b/g, "$1 from your army"],
	// Those are the unit of the WARLORD at first, and later that of another character.
	[
		/\beach time a model in your army['’]s Favoured Champions unit makes\b/gi,
		"While an EMPEROR'S CHILDREN CHARACTER unit from your army is its Favoured Champions, each time a model in that unit makes",
	],
	// "While an enemy unit is unravelling, each time an attack targets that unit, improve …"
	[
		/\bwhile an enemy unit is ([a-z]+), each time an attack targets that unit, (?=improve )/gi,
		"Each time a model from your army makes an attack that targets an enemy unit that is $1, ",
	],
];

/** An aura of the bearer of an enhancement always reaches the bearer's own unit. */
const BEARER_AURA =
	/\b[Ww]hile this unit is within \d+" of the bearer(?:'s unit)?,? /g;

/**
 * Calls the units that a sentence is about "this unit", so that it reads like a rule of a datasheet, and so is "that
 * unit" unless it's an enemy unit.
 */
export function toThisUnit(sentence: string): string {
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
	const text = named.replace(
		THAT_UNIT,
		(_, that: string, _names, noun: string) => `${that} ${noun}`,
	);
	let isEnemy = false;
	return text
		.replace(MENTIONS, (mention: string, ...rest) => {
			const offset: number = rest.at(-3);
			const { enemy, that, your }: Record<string, string | undefined> =
				rest.at(-1);
			if (that) {
				isEnemy ||= TARGETED.test(text.slice(0, offset));
				if (isEnemy) return mention;
				return mention.startsWith("T") ? "This unit" : "this unit";
			}
			isEnemy = Boolean(enemy);
			if (your) return mention.startsWith("Y") ? "This unit" : "this unit";
			return mention;
		})
		.replace(BEARER_AURA, "");
}
