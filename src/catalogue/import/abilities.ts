import type { Condition, Effect } from "@/simulation/effects";
import type { AttackType } from "@/simulation/types";
import type { Ability, ModelProfile, Wargear, Weapon } from "../types";
import { NAMES, splitKeywords } from "./keywords";
import { readMortalWoundsAbility } from "./mortal-wounds";
import {
	addAttack,
	markWeapons,
	takeWeapons,
	type WeaponNames,
} from "./named-weapons";
import {
	type Characteristics,
	CONDITIONS,
	EFFECTS,
	getReplacements,
	readOnlyPhase,
	readPhase,
	readPhrases,
	SUBJECTS,
} from "./phrases";
import { rewordForOwnUnit } from "./rewording";
import type { Row } from "./tables";
import { normaliseName, toPlainText } from "./text";

/** What a sentence says about the attacks it affects. Later sentences often refer back to it. */
interface Sentence {
	side: Ability["side"];
	when: Condition;
	effects: Effect[];
	single: boolean;
	leading: boolean;
	/** Identifies what has to be true for the effects to apply, or 0 if they always do. */
	choice: number;
	isOptionalList: boolean;
	weapon?: string;
	kind?: string[];
}

const LEADING =
	/while (?:this (?:model|unit)|the bearer) is leading an? (?:[a-z' -]+ )?unit/;
/** "That unit" is only this unit's own unit in rules about leading. */
const LED_UNIT = /that unit|models in that unit|a model in that unit/g;
/**
 * "If your unit has the KHORNE keyword" or "if it is an EVERSOR ASSASSIN unit", unlike "and/or if your unit has …",
 * which isn't all that can make what comes next true.
 */
const KIND = new RegExp(
	`(?<!\\band/or )\\b[Ii]f (?:(?:your|this|that) unit|it) (?:is (?:an? )?|(?:also )?has the |includes |contains )${NAMES}(?: keyword| unit\\b|(?=[,.]))`,
	"u",
);

/**
 * Places where a new sentence starts, even when the full stop is missing. "Add 1 to the Hit roll if this unit is below
 * its Starting Strength, and add 1 to the Wound roll as well if it is Below Half-strength" is two sentences, so that
 * each part depends on its own circumstances.
 */
const SENTENCE_START = new RegExp(
	[
		"(?<=[.;]) ",
		" and, (?=if |until )",
		", and (?=(?:add|subtract|improve|worsen) [^,.;]*(?: if |«))",
		// "Ranged weapons … have the [IGNORES COVER] ability, and change the Attacks characteristic of Torrent weapons …"
		", and (?=change the )",
		"(?<=\\]) (?=This unit's |If |\\d-\\d: )",
		// "The bearer's melee weapons have the [PRECISION] ability, and while the bearer is within your army's Hallowed
		// Ground" or ", and all other ranged weapons"
		", and (?=(?:while|all other|weapons «[^»]*») )",
		// "Ranged weapons … have the [IGNORES COVER] ability and each time a model in this unit makes an attack, on a
		// Critical Wound, …", unless both depend on what comes first, as in "While this unit is within 12" …"
		"(?<!\\b(?:[Ww]hile|[Ii]f) [^.;]*),? and (?=each time [^.;]*(?: that targets an? |, (?:if|on a Critical Wound)\\b))",
		// "Add 2 to the Strength characteristic, or add 3 to it and improve the Armour Penetration characteristic instead"
		",? or (?!more\\b|[A-Z]{2})(?=[^.;]* instead\\b(?! (?:if|of)\\b))",
		// "Add 1 to the bearer's Wounds characteristic and add 1 to the Toughness characteristic of models in the
		// bearer's unit", which are about different models
		'(?<=(?:^|\\. )Add \\d+"? to the [^.,;]*characteristics?(?: of [^.,;]*)?),? and (?=add \\d+"? to the )',
		// The results of a table, as in "1-2 +1 A 3-4 +2 S"
		"(?<=\\bD6 RESULT) ",
		" (?=\\d-\\d [+-]\\d )",
	].join("|"),
);
/** A list of abilities to pick one from, in which each sentence with a subject of its own is another choice. */
const ALTERNATIVES = /\bone of the following\b/i;
/** "You can select one of the abilities below", of which only one can be used at a time, or the results of one roll. */
export const ONE_OF =
	/\b(?:select|use|apply) one of the (?:following|[^.:;]*\bbelow)\b|\broll one D6: (?=On a )/i;
/** A choice between abilities of weapons in a single sentence, such as "either the [LETHAL HITS] or [LANCE] ability". */
const EITHER =
	/\b(?:select (?:either|one|from)|have either)\b[^.]*\[[^\]]+\](?:,| or) (?:the )?\[|\bthat ability: \[/i;
/** What a unit does while a doctrine or imperative is active for it, which its army's rule allows one of at a time. */
export const IF_ACTIVE =
	/\b[Ii]f the [A-Za-z]+ (?:doctrine|[Ii]mperative) is active for (?:your|that|this) unit, /;
/** What an ability does after "it can use this ability" is up to the player, even where the sentence doesn't say so. */
const USE = /\b(?:it|you|the bearer) can use this (?:ability|enhancement)\b/i;
/** "Add 2 to the Attacks characteristic instead" replaces what came before, but "instead of only a 6" doesn't. */
const INSTEAD = /\binstead\b(?! of)/i;
/** A characteristic or ability of the enemy unit, which isn't one of this unit. */
const ENEMY = /\bthe target unit has\b/;
/**
 * The models that a transport carries, for each of which it has a bonus, aren't part of a fight, and nothing depends on
 * whether a hit was a critical.
 */
const UNKNOWN =
	/\bfor each [^,.]*\bembarked within\b|\bon a critical hit, that attack has\b/;
/**
 * What a unit does for a character who's attached to it, as in "While a CHARACTER model is leading this unit, that model
 * has …" or "While this model is attached to a unit, other CHARACTER models in this unit have …".
 */
const FOR_CHARACTERS =
	/^While (?:an? [a-z ]+ model is leading this unit, that (?:character(?: model)?|model) has|this model is (?:attached to|leading) a unit, other character models (?:in this|attached to that) unit have) /i;
/** Other units, which a rule is about unless it only needs them to be near. */
const FRIENDLY = /(?<!\bwithin \d+" of (?:an? |one or more )?)\bfriendly\b/;
/**
 * The colon after the heading of a list of sentences, as in "While this unit is empowered: Each time …", unlike the one
 * in "This unit has: +1 T. 4+ Sv."
 */
const HEADING =
	/: (?:this|that|the|each|models?|melee|ranged|attacks|add|subtract|improve|worsen)\b/;
/** Asides that replace or limit the main effect. */
const ASIDE = /\((?:if|to a maximum) [^)]*\)/g;
/** "The bearer's Wounds characteristic" is read as "the Wounds characteristic of the bearer". */
const OWN_CHARACTERISTIC =
	/\b(the bearer|this model|this unit)'s ([a-z]+) characteristic\b/g;
const FEW_TIMES = /\b(?:once|twice) per battle\b/i;
/** Any of the models can use what a unit has of some wargear, such as "once for each token this unit has". */
const FOR_EACH_PIECE = /\bfor each [^.,]*\bthis unit has\b/i;
/** Words that don't change what a rule does once the known phrases are removed. */
const FILLER =
	/\b(?:and|have|has|also|all(?: other)?|can|you|the|(?:of |for )?(?:that attack|those attacks|those weapons)|each time|that targets? an enemy (?:unit|model)|is|as well|in addition|abilit(?:y|ies))|[^a-z0-9"]+/g;

const DEFENSIVE_EFFECTS: Effect["type"][] = [
	"cover",
	"stealth",
	"toughness",
	"save",
	"newSave",
	"wounds",
	"invulnerable",
	"feelNoPain",
	"mortalFeelNoPain",
	"substituteSave",
	"rerollInvulnerableSaves",
	"zeroDamage",
	"zeroUnsavedDamage",
	"zeroFirstUnsavedDamage",
];
const ADDITIVE_EFFECTS: Effect["type"][] = [
	"hitRoll",
	"woundRoll",
	"attacks",
	"strength",
	"ap",
	"damage",
	"skill",
	"toughness",
	"save",
	"wounds",
];

interface Datasheet {
	loadout: string;
	weapons: Pick<Weapon, "name" | "type" | "profiles">[];
	models: ModelProfile[];
	keywords: string[];
}

/** Wargear whose rules only change the model that has it, such as a shield generator, or that the models share. */
export type CarriedWargear = Pick<Wargear, "name" | "abilities" | "pooled">;

/**
 * Reads the abilities of a datasheet that change its attacks or defence, and apart from them those that inflict mortal
 * wounds. In units of several models, wargear that only changes the model that has it is kept apart too, because it
 * depends on how many of them have it.
 * @param weaponNames The names of every weapon, which the abilities of a leader can be about too.
 */
export function importAbilities(
	rows: Row<"Datasheets_abilities">[],
	names: Map<string, string>,
	datasheet: Datasheet,
	weaponNames: WeaponNames,
): {
	abilities: Ability[];
	mortalWounds: Ability[];
	carried: CarriedWargear[];
} {
	const { loadout, weapons, models } = datasheet;
	const own = getCharacteristics(datasheet);
	const size = models.reduce((sum, { maxCount }) => sum + maxCount, 0);
	const abilities: Ability[] = [];
	const mortalWounds: Ability[] = [];
	const carried: CarriedWargear[] = [];
	const findWeapon = (name = "") =>
		weapons.find((other) => normaliseName(other.name) === normaliseName(name))
			?.name;

	for (const row of rows) {
		const name = toPlainText(names.get(row.ability_id ?? "") ?? row.name ?? "");
		if (row.type === "Core") {
			abilities.push(...readCoreAbility(name));
			continue;
		}
		if (
			!["Datasheet", "Wargear", "Primarch", "Psychic"].includes(row.type ?? "")
		) {
			continue;
		}

		const description = toPlainText(row.description ?? "");
		// Some abilities can't be used all the time, aren't part of the default wargear or only belong to
		// one of several models. Those of a Primarch are a list that the player selects from.
		const optional =
			["Primarch", "Psychic"].includes(row.type ?? "") ||
			/once per/i.test(name) ||
			FEW_TIMES.test(description) ||
			(row.type === "Wargear" &&
				!loadout.toLowerCase().includes(name.toLowerCase())) ||
			(size > 1 && /the bearer(?!'s unit)/i.test(description));

		const inflicted = readMortalWoundsAbility(name, description);
		if (inflicted) {
			const { weapon, optional: isChoice, ...ability } = inflicted;
			const onlyWeapon = findWeapon(weapon);
			// Units without weapons, such as Spore Mines, have no other way to attack.
			const isOptional =
				weapons.length > 0 && (isChoice || optional || (weapon && !onlyWeapon));
			mortalWounds.push({
				...ability,
				...(isOptional && { optional: true }),
				...(onlyWeapon && { weapon: onlyWeapon }),
			});
		}

		const read = readAbility(
			name.replace(/ ?\(.*\)$/, ""),
			markWeapons(description, weaponNames, weapons),
			own,
		).map((ability) => addAttack(ability, weaponNames, weapons));
		if (
			row.type === "Wargear" &&
			size > 1 &&
			read.some(({ single }) => single)
		) {
			// How many models have it decides what it does, rather than a switch.
			carried.push({
				name: name.replace(/ \(.*\)$/, ""),
				abilities: FEW_TIMES.test(description)
					? read.map((ability) => ({ ...ability, optional: true }))
					: read,
				...(FOR_EACH_PIECE.test(description) && { pooled: true }),
			});
		} else {
			abilities.push(
				...read.map((ability) =>
					optional ? { ...ability, optional: true } : ability,
				),
			);
		}
	}
	return { abilities, mortalWounds, carried };
}

/** The characteristics that a datasheet's rules can replace, as far as its models or weapons agree on them. */
function getCharacteristics({
	models,
	weapons,
	keywords,
}: Datasheet): Characteristics {
	const profiles = weapons.flatMap(({ profiles }) => profiles);
	return {
		wounds: getMostCommon(models.map(({ wounds }) => wounds)),
		attacks: getMostCommon(
			profiles.map(({ attacks }) => Number(attacks) || undefined),
		),
		strength: getMostCommon(profiles.map(({ strength }) => strength)),
		keywords,
	};
}

/** The value that most of the list has, or nothing if there's none or two are as common. */
function getMostCommon(values: (number | undefined)[]): number | undefined {
	const counts = new Map<number, number>();
	for (const value of values) {
		if (value !== undefined) counts.set(value, (counts.get(value) ?? 0) + 1);
	}
	const [first, second] = [...counts].sort((a, b) => b[1] - a[1]);
	return first && (!second || second[1] < first[1]) ? first[0] : undefined;
}

function readCoreAbility(name: string): Ability[] {
	if (name === "Stealth") {
		const effects: Effect[] = [{ type: "stealth", when: { attack: "ranged" } }];
		return [{ name, side: "defence", effects, single: true }];
	}
	if (name.startsWith("Damaged")) {
		const effects: Effect[] = [{ type: "hitRoll", value: -1 }];
		return [
			{
				name: "Damaged",
				side: "attack",
				effects,
				single: true,
				optional: true,
			},
		];
	}
	return [];
}

/** An ability, and the sentence whose circumstances it depends on, or 0 if it always applies. */
export interface Choice {
	choice: number;
	ability: Ability;
	/** Whether only one of the abilities that have this can be used at a time, as in "X. Or: Y". */
	alternative?: boolean;
	/** The keywords that the unit needs one of for it, if the sentence says so. */
	kind?: string[];
}

/**
 * Returns one ability for every set of effects that applies under the same circumstances.
 * @param own The characteristics and keywords of the datasheet whose ability it is, if it belongs to one.
 */
export function readAbility(
	name: string,
	description: string,
	own?: Characteristics,
): Ability[] {
	const characters = FOR_CHARACTERS.test(description);
	const text = description.replace(FOR_CHARACTERS, "This unit has ");
	return readChoices(name, text, own).map(({ ability }) =>
		characters ? { ...ability, characters } : ability,
	);
}

/**
 * Reads an ability like readAbility, in the order in which its sentences mention the effects.
 * @param isKeyword Tells the keywords of units from other words, so that the choices know which units they're for. The
 * player judges that without it.
 */
export function readChoices(
	name: string,
	description: string,
	own?: Characteristics,
	isKeyword: (name: string) => boolean = () => false,
): Choice[] {
	const abilities = new Map<string, Choice>();
	// New characteristics of other units can't be read as a difference to those of this datasheet.
	const isAboutOthers =
		/\bfriendly\b/i.test(description) ||
		new RegExp(LEADING.source, "i").test(description);
	const phrases =
		own && !isAboutOthers ? [...getReplacements(own), ...EFFECTS] : EFFECTS;
	let previous: Sentence | undefined;
	let isAlternatives = false;
	let isOneOf = false;
	/** What the last sentence that has effects does, which "Or:" and "instead" offer something in place of. */
	let last: Choice[] = [];
	/** The sentence that lets the player use the ability, if there's one, and the attacks of the phase it's used in. */
	let use: { number: number; attack?: AttackType } | undefined;

	const text = rewordForOwnUnit(description, own?.keywords);
	const phase = readOnlyPhase(text);
	/** Whether the rule has said that it only lasts for its phase, whose attacks it's about from then on. */
	let isForPhase = false;
	for (const [index, part] of text.split(SENTENCE_START).entries()) {
		const { kind, rest } = findKind(part, isKeyword);
		const marked = takeWeapons(rest);
		const read = readSentence(
			marked.text.toLowerCase(),
			index + 1,
			phrases,
			previous,
			isAlternatives,
		);
		isForPhase ||= /until the end of the phase/i.test(part);
		isOneOf ||= ONE_OF.test(part);
		isAlternatives ||= isOneOf || ALTERNATIVES.test(part);
		if (!use && USE.test(part)) {
			use = { number: index + 1, attack: readPhase(part) };
		}
		if (!read) continue;

		const sentence: Sentence = {
			...read,
			choice: read.choice || (use?.number ?? 0),
			weapon: marked.weapon ?? read.weapon,
			kind: kind ?? read.kind,
		};
		previous = sentence;
		const { single, leading, choice, weapon } = sentence;
		const isReplacement = INSTEAD.test(part.replace(ASIDE, ""));
		const isEither = EITHER.test(part);
		const isOneActive = IF_ACTIVE.test(part);
		const isOther = /^or:/i.test(part) || isReplacement;
		const current: Choice[] = [];
		for (const { when, ...value } of sentence.effects) {
			// Datasheets don't keep the player from using both, which would add them up.
			if (own && isReplacement && ADDITIVE_EFFECTS.includes(value.type)) {
				continue;
			}
			const attack = use?.attack ?? phase;
			const effect = addCondition(
				value,
				attack && isForPhase ? { attack, ...when } : when,
			);
			const side = isDefensive(effect) ? "defence" : sentence.side;
			const key = [side, single, leading, choice, weapon, sentence.kind];
			if (isEither) key.push(JSON.stringify(effect));
			const found: Choice = abilities.get(key.join()) ?? {
				choice,
				...(sentence.kind && { kind: sentence.kind }),
				ability: {
					name,
					side,
					effects: [],
					...(single && { single }),
					...(leading && { leading }),
					...(choice > 0 && { optional: true }),
					...(weapon && { weapon }),
				},
			};
			const isNew = found.ability.effects.every(
				(other) => JSON.stringify(other) !== JSON.stringify(effect),
			);
			if (isNew) found.ability.effects.push(effect);
			abilities.set(key.join(), found);
			current.push(found);
		}
		const alternatives = isOther ? [...last, ...current] : current;
		if (isOther || isOneOf || isEither || isOneActive) {
			for (const alternative of alternatives) alternative.alternative = true;
		}
		if (current.length > 0) last = current;
	}
	return [...abilities.values()];
}

/** Finds the keywords that a sentence needs the unit to have, if they're all known, and returns what else it says. */
function findKind(
	sentence: string,
	isKeyword: (name: string) => boolean,
): { kind?: string[]; rest: string } {
	const kind = splitKeywords(KIND.exec(sentence)?.groups?.names ?? "");
	if (kind.length === 0 || !kind.every(isKeyword)) return { rest: sentence };
	// What such units have instead of the others is all that they have.
	return { kind, rest: sentence.replace(KIND, "").replace(INSTEAD, "") };
}

/** Whether an effect is always one for the unit that's attacked. */
function isDefensive(effect: Effect): boolean {
	return (
		DEFENSIVE_EFFECTS.includes(effect.type) ||
		((effect.type === "limitedReroll" || effect.type === "changeToSix") &&
			effect.rolls.includes("save"))
	);
}

/**
 * Reads what a sentence does to the attacks.
 * @param isAlternative Whether the sentence is one of a list of abilities to pick one from.
 */
function readSentence(
	sentence: string,
	number: number,
	phrases: typeof EFFECTS,
	previous?: Sentence,
	isAlternative = false,
): Sentence | null {
	const isLeading = LEADING.test(sentence);
	const text = (
		isLeading
			? sentence.replace(LEADING, "").replace(LED_UNIT, "this unit")
			: sentence
	)
		.replace(ASIDE, "")
		.replace(OWN_CHARACTERISTIC, "the $2 characteristic of $1");

	const effects = readPhrases(text, phrases);
	// The heading of a table says whose attacks its results are about.
	if (effects.found.length === 0 && !/\bd6 result$/.test(text)) return null;
	if (ENEMY.test(text) || UNKNOWN.test(text)) return null;

	const conditions = readPhrases(effects.rest, CONDITIONS);
	const subjects = readPhrases(conditions.rest, SUBJECTS);
	const subject = subjects.found[0];
	// Rules about friendly units don't affect the unit that has the ability.
	if (!subject && (!previous || FRIENDLY.test(text))) return null;

	const context = subject ? undefined : previous;
	// "All other ranged weapons" are those of the unit that the first half of the sentence says is led.
	const isRest = /^(?:all other |weapons )/.test(text);
	const isSameUnit = context ?? (isRest ? previous : null);
	const attack = subject?.attack?.trim() as Condition["attack"];
	const when: Condition = Object.assign(
		{ ...context?.when },
		attack ? { attack } : {},
		subject?.psychic ? { psychic: true } : {},
		...conditions.found,
	);

	const isUnclear = subjects.rest.replace(FILLER, "") !== "";
	const isOptionalList = previous?.isOptionalList ?? false;
	return {
		side: subject?.side ?? previous?.side ?? "attack",
		when,
		effects: effects.found.flat().map((effect) => addCondition(effect, when)),
		single: (subject ?? previous)?.single ?? false,
		leading: isLeading || (isSameUnit?.leading ?? false),
		choice:
			isUnclear || (isAlternative && subject)
				? number
				: context || isOptionalList
					? (previous?.choice ?? 0)
					: 0,
		// The heading of a list, such as "While this unit is empowered:", applies to the whole list.
		isOptionalList: isOptionalList || (isUnclear && HEADING.test(text)),
		weapon: context?.weapon,
		kind: context?.kind,
	};
}

function addCondition(effect: Effect, condition: Condition = {}): Effect {
	const when = { ...condition, ...effect.when };
	return Object.keys(when).length > 0 ? { ...effect, when } : effect;
}
