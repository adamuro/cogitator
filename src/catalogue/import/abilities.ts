import type { Condition, Effect } from "@/simulation/effects";
import type { Ability } from "../types";
import { CONDITIONS, EFFECTS, readPhrases, SUBJECTS } from "./phrases";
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
}

const LEADING = /while this (?:model|unit) is leading a unit/;
/** "That unit" is only this unit's own unit in rules about leading. */
const LED_UNIT = /that unit|models in that unit|a model in that unit/g;
const WEAPON =
	/ with (?:its|their|an?) (?!ranged weapon|melee weapon)([a-z' -]+?)(?= that targets?| against|,)/;

/** Places where a new sentence starts, even when the full stop is missing. */
const SENTENCE_START =
	/(?<=[.;]) | and, (?=if )|(?<=\]) (?=This unit's |If |\d-\d: )/;
/** Asides that replace or limit the main effect. */
const ASIDE = /\((?:if|to a maximum) [^)]*\)/g;
/** Words that don't change what a rule does once the known phrases are removed. */
const FILLER =
	/\b(?:and|have|has|also|can|you|the|(?:of |for )?(?:that attack|those attacks)|each time|that targets? an enemy unit|is|as well|in addition)\b|[^a-z0-9"]+/g;

const DEFENSIVE_EFFECTS: Effect["type"][] = [
	"toughness",
	"save",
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
];

interface Datasheet {
	loadout: string;
	weapons: string[];
	models: number;
}

/** Reads the abilities of a datasheet that change its attacks or defence. */
export function importAbilities(
	rows: Row[],
	names: Map<string, string>,
	{ loadout, weapons, models }: Datasheet,
): Ability[] {
	return rows.flatMap((row) => {
		const name = toPlainText(names.get(row.ability_id ?? "") ?? row.name ?? "");
		if (row.type === "Core") return readCoreAbility(name);
		if (!["Datasheet", "Wargear", "Primarch"].includes(row.type ?? ""))
			return [];

		const description = toPlainText(row.description ?? "");
		// Some abilities can't be used all the time, aren't part of the default wargear or only belong to
		// one of several models.
		const optional =
			/once per/i.test(name) ||
			/\b(?:once|twice) per battle\b/i.test(description) ||
			(row.type === "Wargear" &&
				!loadout.toLowerCase().includes(name.toLowerCase())) ||
			(models > 1 && /the bearer(?!'s unit)/i.test(description));

		return readAbility(name.replace(/ \(.*\)$/, ""), description).map(
			({ weapon, ...ability }) => {
				const onlyWeapon = weapons.find(
					(other) => normaliseName(other) === normaliseName(weapon ?? ""),
				);
				return {
					...ability,
					...(onlyWeapon && { weapon: onlyWeapon }),
					...((optional || (weapon && !onlyWeapon)) && { optional: true }),
				};
			},
		);
	});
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

/** Returns one ability for every set of effects that applies under the same circumstances. */
export function readAbility(name: string, description: string): Ability[] {
	return readChoices(name, description).map(({ ability }) => ability);
}

/** Reads an ability like readAbility, in the order in which its sentences mention the effects. */
export function readChoices(name: string, description: string): Choice[] {
	const abilities = new Map<string, Choice>();
	let previous: Sentence | undefined;

	for (const [index, text] of description.split(SENTENCE_START).entries()) {
		const sentence = readSentence(text.toLowerCase(), index + 1, previous);
		if (!sentence) continue;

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

function readSentence(
	sentence: string,
	number: number,
	previous?: Sentence,
): Sentence | null {
	const isLeading = LEADING.test(sentence);
	const text = (
		isLeading
			? sentence.replace(LEADING, "").replace(LED_UNIT, "this unit")
			: sentence
	).replace(ASIDE, "");

	const weapon = text.match(WEAPON)?.[1];
	const effects = readPhrases(text.replace(WEAPON, ""), EFFECTS);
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
		choice: isUnclear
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
