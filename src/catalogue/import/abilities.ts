import type { Condition, Effect } from "@/simulation/effects";
import type { AttackType, WeaponProfile } from "@/simulation/types";
import type { Ability, ModelProfile, Weapon } from "../types";
import {
	type Characteristics,
	CONDITIONS,
	EFFECTS,
	getReplacements,
	readPhrases,
	SUBJECTS,
} from "./phrases";
import type { Row } from "./tables";
import { capitalise, normaliseName, toPlainText } from "./text";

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
}

const LEADING =
	/while (?:this (?:model|unit)|the bearer) is leading an? (?:[a-z' -]+ )?unit/;
/** "That unit" is only this unit's own unit in rules about leading. */
const LED_UNIT = /that unit|models in that unit|a model in that unit/g;
const WEAPON =
	/ with (?:its|their|an?) (?!(?:ranged |melee |psychic )?weapons?\b|(?:ranged |melee )?attack)([a-z' -]+?)(?= that targets?| against|,)/;
/** "Attacks made with this model's kustom krumpa weapon" are this model's attacks with that weapon. */
const OWN_WEAPON =
	/attacks made with (this model|the bearer|this unit)'s ([a-z' -]+?) weapons? (?=can|have|has)/;

/**
 * Places where a new sentence starts, even when the full stop is missing. "Add 1 to the Hit roll if this unit is below
 * its Starting Strength, and add 1 to the Wound roll as well if it is Below Half-strength" is two sentences, so that
 * each part depends on its own circumstances.
 */
const SENTENCE_START =
	/(?<=[.;]) | and, (?=if )|, and (?=(?:add|subtract|improve|worsen) [^,.;]* if )|(?<=\]) (?=This unit's |If |\d-\d: )/;
/** A list of abilities to pick one from, in which each sentence with a subject of its own is another choice. */
const ALTERNATIVES = /\bone of the following\b/i;
/** What an ability does after "it can use this ability" is up to the player, even where the sentence doesn't say so. */
const USE = /\b(?:it|you|the bearer) can use this (?:ability|enhancement)\b/i;
/** Asides that replace or limit the main effect. */
const ASIDE = /\((?:if|to a maximum) [^)]*\)/g;
/** "The bearer's Wounds characteristic" is read as "the Wounds characteristic of the bearer". */
const OWN_CHARACTERISTIC =
	/\b(the bearer|this model|this unit)'s ([a-z]+) characteristic\b/g;
/** Words that don't change what a rule does once the known phrases are removed. */
const FILLER =
	/\b(?:and|have|has|also|can|you|the|(?:of |for )?(?:that attack|those attacks)|each time|that targets? an enemy unit|is|as well|in addition|an? move characteristic of \d+"|abilit(?:y|ies)|lone operative|infiltrators|scouts \d+"|deep strike)|[^a-z0-9"]+/g;

/** An aura that reaches the unit of the model that has it, as long as the unit has the keywords. */
const AURA =
	/while an? friendly ([a-z' -]+?) unit is within \d+" of (?:the bearer|this model|this unit)(?:'s unit)?,? ([^.]*)/gi;
/** A friendly unit that the ability can select, which can be the unit itself if it has the keywords. */
const SELECTED =
	/(?:at the start of [^,.]+, )?select one friendly ([a-z' -]+?) unit within \d+" of (?:the bearer|this model|this unit)(?:'s unit)?\. ?(.*)/i;
/** An enemy unit that can't have cover, which is as if the attacks of this unit ignored it. */
const NO_COVER =
	/(?:that|the selected) (?:enemy )?unit cannot have the benefit of cover/gi;
/** Rules that take cover away once the unit has shot only help the attacks that come after. */
const AFTER_SHOOTING = /\b(?:has|have) shot\b|\bhit by\b|after resolving/i;

const DEFENSIVE_EFFECTS: Effect["type"][] = [
	"cover",
	"toughness",
	"save",
	"wounds",
	"invulnerable",
	"feelNoPain",
	"mortalFeelNoPain",
	"substituteSave",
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

/** Wargear whose rules only change the model that has it, such as a shield generator. */
export interface CarriedWargear {
	name: string;
	abilities: Ability[];
}

/**
 * Reads the abilities of a datasheet that change its attacks or defence. In units of several models, wargear
 * that only changes the model that has it is kept apart, because it depends on how many of them have it.
 */
export function importAbilities(
	rows: Row[],
	names: Map<string, string>,
	datasheet: Datasheet,
): { abilities: Ability[]; carried: CarriedWargear[] } {
	const { loadout, weapons, models } = datasheet;
	const own = getCharacteristics(datasheet);
	const size = models.reduce((sum, { maxCount }) => sum + maxCount, 0);
	const abilities: Ability[] = [];
	const carried: CarriedWargear[] = [];

	for (const row of rows) {
		const name = toPlainText(names.get(row.ability_id ?? "") ?? row.name ?? "");
		if (row.type === "Core") {
			abilities.push(...readCoreAbility(name));
			continue;
		}
		if (!["Datasheet", "Wargear", "Primarch"].includes(row.type ?? "")) {
			continue;
		}

		const description = toPlainText(row.description ?? "");
		// Some abilities can't be used all the time, aren't part of the default wargear or only belong to
		// one of several models.
		const optional =
			/once per/i.test(name) ||
			/\b(?:once|twice) per battle\b/i.test(description) ||
			(row.type === "Wargear" &&
				!loadout.toLowerCase().includes(name.toLowerCase())) ||
			(size > 1 && /the bearer(?!'s unit)/i.test(description));

		const read = readAbility(
			name.replace(/ \(.*\)$/, ""),
			description,
			own,
		).map(({ weapon, ...ability }) => {
			const onlyWeapon = weapons.find(
				(other) => normaliseName(other.name) === normaliseName(weapon ?? ""),
			)?.name;
			return {
				ability: { ...ability, ...(onlyWeapon && { weapon: onlyWeapon }) },
				// The rule is about a weapon that the datasheet doesn't have.
				isUnclear: Boolean(weapon && !onlyWeapon),
			};
		});
		if (
			row.type === "Wargear" &&
			size > 1 &&
			read.some(({ ability }) => ability.single)
		) {
			// How many models have it decides what it does, rather than a switch. What's unclear is left out,
			// so that it doesn't change the bearer's other weapons.
			carried.push({
				name: name.replace(/ \(.*\)$/, ""),
				abilities: read.flatMap(({ ability, isUnclear }) =>
					isUnclear ? [] : ability,
				),
			});
		} else {
			abilities.push(
				...read.map(({ ability, isUnclear }) =>
					optional || isUnclear ? { ...ability, optional: true } : ability,
				),
			);
		}
	}
	return { abilities, carried };
}

/** The characteristics that a datasheet's rules can replace, as far as its models or weapons agree on them. */
function getCharacteristics({
	models,
	weapons,
	keywords,
}: Datasheet): Characteristics {
	const ofWeapons = (
		type: AttackType,
		read: (profile: WeaponProfile) => number | undefined,
	) =>
		getMostCommon(
			weapons
				.filter((weapon) => weapon.type === type)
				.flatMap(({ profiles }) => profiles.map(read)),
		);
	return {
		wounds: getMostCommon(models.map(({ wounds }) => wounds)),
		save: getMostCommon(models.map(({ save }) => save)),
		skill: {
			ranged: ofWeapons("ranged", ({ skill }) => skill),
			melee: ofWeapons("melee", ({ skill }) => skill),
		},
		ap: {
			ranged: ofWeapons("ranged", ({ ap }) => ap),
			melee: ofWeapons("melee", ({ ap }) => ap),
		},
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
		const effects: Effect[] = [{ type: "cover", when: { attack: "ranged" } }];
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
	return readChoices(name, description, own).map(({ ability }) => ability);
}

/** Reads an ability like readAbility, in the order in which its sentences mention the effects. */
export function readChoices(
	name: string,
	description: string,
	own?: Characteristics,
): Choice[] {
	const abilities = new Map<string, Choice>();
	// New characteristics of other units can't be read as a difference to those of this datasheet.
	const isAboutOthers = [LEADING, AURA, SELECTED].some((pattern) =>
		new RegExp(pattern.source, "i").test(description),
	);
	const phrases =
		own && !isAboutOthers ? [...getReplacements(own), ...EFFECTS] : EFFECTS;
	let previous: Sentence | undefined;
	let isAlternatives = false;
	/** The sentence that lets the player use the ability, if there's one. */
	let use = 0;

	const text = rewriteForOwnUnit(description, own?.keywords);
	for (const [index, part] of text.split(SENTENCE_START).entries()) {
		const read = readSentence(
			part.toLowerCase(),
			index + 1,
			phrases,
			previous,
			isAlternatives,
		);
		isAlternatives ||= ALTERNATIVES.test(part);
		if (!use && USE.test(part)) use = index + 1;
		if (!read) continue;

		const sentence = use && !read.choice ? { ...read, choice: use } : read;
		previous = sentence;
		const { single, leading, choice, weapon } = sentence;
		for (const effect of sentence.effects) {
			const side = DEFENSIVE_EFFECTS.includes(effect.type)
				? "defence"
				: sentence.side;
			const key = [side, single, leading, choice, weapon].join();
			const found = abilities.get(key) ?? {
				choice,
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
			found.ability.effects.push(effect);
			abilities.set(key, found);
		}
	}
	return [...abilities.values()];
}

/**
 * Rewrites what rules say about other units in ways that include this one, so that they read like rules about this
 * unit: an aura that reaches it, a friendly unit that it can select, and an enemy unit that can't have cover against
 * its attacks. Auras and selections only count if the unit has the keywords that they ask for.
 */
function rewriteForOwnUnit(description: string, keywords?: string[]): string {
	const hasKeywords = (names: string) =>
		keywords !== undefined &&
		names
			.toUpperCase()
			.split(/\s+/)
			.every((word) =>
				keywords.some((keyword) => keyword.split(/\s+/).includes(word)),
			);
	const toThisUnit = (text: string) =>
		text.replace(/\bthat unit\b/gi, "this unit");

	const text = AFTER_SHOOTING.test(description)
		? description
		: description.replace(
				NO_COVER,
				"this unit's ranged attacks have the [IGNORES COVER] ability",
			);
	return (
		text
			.replace(AURA, (aura, names: string, rest: string) =>
				hasKeywords(names) ? toThisUnit(capitalise(rest)) : aura,
			)
			// The player might select another unit, so the words that are left make it optional.
			.replace(SELECTED, (selection, names: string, rest: string) =>
				hasKeywords(names)
					? `If this unit is selected, ${toThisUnit(rest)}`
					: selection,
			)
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

	const ownWeapon = text.match(OWN_WEAPON);
	const weapon = ownWeapon?.[2] ?? text.match(WEAPON)?.[1];
	const effects = readPhrases(
		text.replace(OWN_WEAPON, "$1's attacks ").replace(WEAPON, ""),
		phrases,
	);
	if (effects.found.length === 0) return null;

	const conditions = readPhrases(effects.rest, CONDITIONS);
	const subjects = readPhrases(conditions.rest, SUBJECTS);
	const subject = subjects.found[0];
	// Rules about friendly units don't affect the unit that has the ability.
	if (!subject && (!previous || /friendly/.test(text))) return null;

	const context = subject ? undefined : previous;
	const attack = subject?.attack?.trim() as Condition["attack"];
	const when: Condition = Object.assign(
		{ ...context?.when },
		attack ? { attack } : {},
		subject?.psychic ? { psychic: true } : {},
		...conditions.found,
	);

	const isUnclear = subjects.rest.replace(FILLER, "") !== "";
	const isOptionalList = previous?.isOptionalList ?? false;
	const isReplacement = text.includes("instead");
	return {
		side: subject?.side ?? previous?.side ?? "attack",
		when,
		effects: effects.found
			.flat()
			.filter(({ type }) => !isReplacement || !ADDITIVE_EFFECTS.includes(type))
			.map((effect) => addCondition(effect, when)),
		single: (subject ?? previous)?.single ?? false,
		leading: isLeading || (context?.leading ?? false),
		choice:
			isUnclear || (isAlternative && subject)
				? number
				: context || isOptionalList
					? (previous?.choice ?? 0)
					: 0,
		// The heading of a list, such as "While this unit is empowered:", applies to the whole list.
		isOptionalList:
			isOptionalList || (isUnclear && subjects.rest.includes(":")),
		weapon: weapon ?? context?.weapon,
	};
}

function addCondition(effect: Effect, condition: Condition): Effect {
	const when = { ...condition, ...effect.when };
	return Object.keys(when).length > 0 ? { ...effect, when } : effect;
}
