import type { AttackType } from "@/simulation/types";
import { OWN_UNIT, readOnlyPhase } from "./phrases";

/** A wording, and what it means for this unit. Attacks that could be of any kind are those of the rule's phase. */
type Rewording = [pattern: RegExp, own: string];

/** Units, by their keywords, as in "HERETIC ASTARTES INFANTRY or HERETIC ASTARTES MOUNTED". */
const NAMES = "(?<names>[\\p{L}' /-]+?)";
const EXCLUDING = "(?: ?\\(excluding (?<excluded>[^)]*)\\))?";
const WITHIN =
	"(?:wholly )?within \\d+\" of (?:the bearer|this (?:model|unit))(?:'s unit)?";

/** Friendly units, which the unit itself can be one of. */
const FRIENDLY: Rewording[] = [
	// An aura, which reaches the unit of the model that has it.
	[
		new RegExp(
			`\\bwhile an? friendly ${NAMES} unit${EXCLUDING} is ${WITHIN},? (?<rest>[^.]*)`,
			"giu",
		),
		"$<rest>",
	],
	[
		new RegExp(
			`\\bfriendly ${NAMES} units${EXCLUDING} ${WITHIN} (?=can|have)`,
			"giu",
		),
		"this unit ",
	],
	// The player might select another unit, so the words that are left make it optional.
	[
		new RegExp(
			`(?:\\bat the start of [^,.]+, )?\\bselect one friendly ${NAMES} unit ${WITHIN}\\. ?(?<rest>.*)`,
			"giu",
		),
		"If this unit is selected, $<rest>",
	],
	// "That unit is shrouded: …, friendly shrouded units more than 12" from that enemy unit have Stealth"
	[
		/(?<=\bthis unit is shrouded\b.*)\bfriendly shrouded units\b/gi,
		"this unit",
	],
];

/** "PALADIN SQUAD models in this unit", which are the datasheet's own models, but not a character who leads them. */
const OWN_MODELS: Rewording[] = [
	[
		/\b(?!CHARACTER )(?<names>\p{Lu}[\p{Lu}'’-]+(?: \p{Lu}[\p{Lu}'’-]+)*) models in this unit\b/gu,
		"this model",
	],
	// "A roll made for a Klaivex or Incubi model in this unit"
	[
		/(?<=\bmade for )an? (?<names>\p{Lu}\p{Ll}+(?:(?: or)? \p{Lu}\p{Ll}+)*) model in this unit\b/gu,
		"this model",
	],
];

/** Friendly units that attack an enemy unit which the player has selected. */
const FRIENDLY_ATTACKS: Rewording[] = [
	[
		new RegExp(
			`\\beach time an? (?:model in an? )?(?:friendly )?${NAMES} (?:model|unit)(?: from your army)? makes an? (?<attack>(?:melee |ranged )?)attack (?:that targets|against) (?=that |your [a-z ]+ target\\b)`,
			"giu",
		),
		"each time this unit makes a $<attack>attack that targets ",
	],
	[
		/\beach time an? (?<attack>(?:melee |ranged )?)attack targets (?=that enemy unit\b)/gi,
		"each time this unit makes a $<attack>attack that targets ",
	],
	[
		new RegExp(
			`\\bfriendly ${NAMES} units' (?=(?:[^ ]+ )?attacks that target that enemy unit\\b)`,
			"giu",
		),
		"this unit's ",
	],
	// Anyone's attacks, so those of this unit too.
	[
		/(?<=\bselect one (?:visible )?enemy unit\b.*(?:^|[.,:] ))(?=(?:melee |ranged )?attacks that target that (?:enemy )?unit (?:can|have) )/gi,
		"this unit's ",
	],
];

/** An enemy unit that's near or that the player has selected, whose attacks only matter if they target this unit. */
const ENEMY_ATTACKS: Rewording[] = [
	[
		/\beach time (?:a model in )?that (?:enemy )?unit makes an? (?<attack>(?:melee |ranged |psychic )?)attack(?=, subtract 1 from the (?:hit|wound) roll\b)/gi,
		"each time a $<attack>attack targets this unit, if that unit makes it",
	],
	[
		/\bthat (?:enemy )?unit(?:'s (?<attack>(?:melee |ranged )?)(?:attacks|weapons) have| has) (?=-1 (?:to hit rolls|to wound rolls|A\b)|(?:the )?\[hazardous\])/gi,
		"$<attack>attacks that target this unit, if that unit makes them, have ",
	],
	[
		/\bsubtract 1 from the attacks characteristic of weapons equipped by models in that (?:enemy )?unit\b/gi,
		"each time a $<attack>attack targets this unit, if that unit makes it, subtract 1 from the attacks characteristic",
	],
	[
		/\b(?<attack>(?:melee |ranged |psychic )?)weapons equipped by models in that (?:enemy )?unit have (?=the \[hazardous\])/gi,
		"$<attack>attacks that target this unit, if that unit makes them, have ",
	],
	[
		/\bworsen the weapon skill and ballistic skill characteristics of that enemy (?:[a-z]+ )?unit's weapons by 1\b/gi,
		"$<attack>attacks that target this unit, if that unit makes them, have -1 BS and WS",
	],
	[
		/\bsubtract 1 from the toughness characteristic of models in that (?:enemy )?unit\b/gi,
		"this unit's attacks that target that unit have -1 to the target's T",
	],
];

/** Other words for what the reader knows, whatever a rule is about. */
const OTHER_WORDS: [pattern: RegExp, known: string][] = [
	// The model, by one of its keywords.
	[/\bthis (?:PSYKER|FORTIFICATION)(?: model)?(?: (?='s\b))?/g, "this model"],
	// "While a friendly HERETIC ASTARTES unit is within 6" (excluding DAMNED units) of this model"
	[/( is within \d+")( \(excluding [^)]*\))/gi, "$2$1"],
	// "A ranged attack made by this model targets an INFANTRY unit", or "is allocated to a VEHICLE model"
	[
		new RegExp(
			`\\b(an? (?:melee |ranged |psychic )?attack) made by (${OWN_UNIT}|an? [a-z' -]+? (?:model|unit)) (?:targets|is allocated to) (?:a model in )?`,
			"gi",
		),
		"$2 makes $1 that targets ",
	],
	[
		/\b((?:add|subtract) \d (?:to|from)) that attack's ([a-z ]+?) characteristic\b/gi,
		"$1 the $2 characteristic of that attack",
	],
	// "Ranged weapons models in this unit are equipped with"
	[
		new RegExp(`\\b(weapons) (${OWN_UNIT}) (?:are|is) equipped with\\b`, "gi"),
		"$1 equipped by $2",
	],
	// Attacks of enemy models, such as "melee weapons equipped by enemy models … while targeting this model's unit".
	[
		/\b((?:melee |ranged )?)weapons equipped by enemy models have (.+?) while targeting (this (?:unit|model's unit))\b/gi,
		"$1attacks that target $3 have $2",
	],
	[
		/\beach time an enemy unit (within \d+" of this (?:unit|model)) targets (this (?:unit|model))\b/gi,
		"each time an attack targets $2, if it's $1",
	],
	// "When making ranged attacks with its weapons «Demolisher cannon», this model can target enemy units within Engagement
	// Range of it (provided no other friendly units are also within Engagement Range of that enemy unit)"
	[
		/\btarget enemy units within Engagement Range of (?:it|that unit|this unit)(?: \(including with Blast weapons\))?,? \(?provided no other friendly units are also within Engagement Range of that enemy unit\)?/gi,
		"target units that it's engaged with",
	],
	[
		/\b(do(?:es)?) not suffer the penalty to (?:its|their|the) Hit rolls? for (?:being within Engagement Range of one or more enemy units|making ranged attacks while enemy units are within Engagement Range of it)/gi,
		"$1 not suffer the penalty for being engaged",
	],
	[
		/\b(?:when making ranged attacks, )?((?:this|your) (?:model|unit)) (?=does not suffer the penalty for being engaged)/gi,
		"$1's ranged attacks ",
	],
	[
		/\bwhen doing so, such models (?=do not suffer the penalty for being engaged)([^.(]*) \(excluding attacks made with ([a-z ]+) weapons\)/gi,
		"this unit's ranged attacks (excluding [$2] attacks) $1",
	],
	[
		/\bwhen making ranged attacks with Blast weapons, (?=models in this unit can target\b)/gi,
		"",
	],
	// What such shooting costs the unit itself, which doesn't change what it does to the target.
	[
		/(\bnot suffer the penalty for being engaged), but each time [^.]*? on an unmodified Hit roll of 1, (?:your|this) unit suffers [^.]*/gi,
		"$1",
	],
	[
		/\bwhen making ranged attacks with its (weapons «[^»]*»), (this model) (?=can target)/gi,
		"$2's $1 ",
	],
	// What Fire Overwatch does differently for the unit, which only matters in Overwatch.
	[
		/\b(?:each time )?you (?:can )?target (this unit|the bearer's unit) with the Fire Overwatch Stratagem\b[^.]*?\bhits are scored on (?=unmodified hit rolls of )/gi,
		"$1's snap shooting attacks hit on ",
	],
	[
		/ (?:(?:when|while) resolving that stratagem|until that stratagem is resolved)\b/gi,
		"",
	],
	[
		/\b(unmodified hit rolls of \d\+), or (?:on )?(unmodified hit rolls of \d\+) instead (if [^.]*)/gi,
		"$1. $3, $2 instead",
	],
	[/\bif you do: (?=this unit's snap shooting attacks\b)/gi, ""],
	// "If this unit's weapons «Blitzkannon» targets a unit (excluding MONSTER / VEHICLE units), that weapon has +6 A"
	[
		/\bif (this (?:unit|model)'s (?:melee |ranged )?weapons «[^»]*») targets? ([^.,]*), that weapon has\b/gi,
		"$1 that targets $2 have",
	],
	// As many models as a transport can carry, as the name of the rule says.
	[
		/\+\d+ (A) for each model embarked within this unit \(to a maximum of (\+\d+) A ?\)/g,
		"$2 $1 if it's fully loaded",
	],
	// "One model with this ability can use it …. If it does, … ranged weapons equipped by that model have …"
	[
		/(?<=\bone model with this ability can use it\b.*\bequipped by )that model\b/gi,
		"this model",
	],
	// All of the datasheet's models, but not a character who leads them.
	[
		/\b(?:non- ?CHARACTER models in this unit\b|a model in this unit \(excluding CHARACTER models\))/g,
		"this model",
	],
	// Nobody leads those, which are units of their own.
	[/ \(excluding Support Weapon models\)/gi, ""],
	// Other ways to say "you can change the result of one Hit roll … made for this model to an unmodified 6"
	[
		/\bafter an? (hit roll), an? (wound roll),? or an? (saving throw) is (made for [^,.]+), you can change the result of that roll (?=to an unmodified 6\b)/gi,
		"you can change the result of one $1, one $2 or one $3 $4 ",
	],
	[
		/\bjust after making an? (hit roll), an? (wound roll),? or an? (saving throw) for ([^,.]+), (if [^.]*\. If it does,) treat the result as an unmodified roll of 6 instead\b/gi,
		"$5 change the result of one $1, one $2 or one $3 made for $4 to an unmodified 6",
	],
	// "Select one of the following abilities: [SUSTAINED HITS 1]; [LETHAL HITS]. … weapons … have that selected ability."
	[/(?<=\]); (?=\[)/g, ", "],
	[
		/\bselect one of the following abilities: (\[[^\]]+\](?:, \[[^\]]+\])+)\. ([^.]*? ha(?:s|ve) that )(?:selected )?ability\b/gi,
		"$2ability: $1",
	],
	[
		/\bselect one of the abilities below\. ([^.]*? ha(?:s|ve) that ability)\. (?=\[)/gi,
		"$1: ",
	],
	// "Each time an attack with this model's weapons «Gaping maw» targets an INFANTRY, MOUNTED or BEASTS unit"
	[
		/\beach time an attack with (this (?:unit|model))('s weapons «[^»]*») targets\b/gi,
		"each time $1 makes an attack with $1$2 that targets",
	],
	// "Each time a Hazardous test is taken for that unit, you can re-roll the result"
	[
		/\beach time a hazardous test is taken for (this unit|that unit), you can re-roll the result\b/gi,
		"$1 can re-roll hazard rolls",
	],
	[
		/\beach time (a model in (?:this|the bearer's) unit) takes a hazardous test for (a psychic weapon), you can re-roll the result\b/gi,
		"$1 can re-roll hazard rolls with $2",
	],
	[
		/\bcan re-roll: (rolls to determine the A of a weapon)\. hazard rolls\b/gi,
		"can re-roll $1 and can re-roll hazard rolls",
	],
	// Only the models with two of a weapon have this, which the player knows.
	[
		/\bif a model in (this unit) is equipped with 2 (weapons «[^»]*»), those weapons have\b/gi,
		"if it has two of them, $1's $2 have",
	],
];

/** "In a turn this unit made a charge move, this unit's: weapons «Thunder Hammer» have …. weapons «Chainsword» have …." */
const LISTED_WEAPONS =
	/(?<heading>[^.:]*\bthis (?:unit|model)'s): (?<list>(?:(?:melee |ranged )?weapons «[^»]*» ha(?:s|ve) [^.]*(?:\. ?|$))+)/gi;

/**
 * "Ignore modifiers to your unit's: BS. Hit rolls and wound rolls.", or "to the following: that attack's Ballistic Skill
 * characteristic; the Hit roll.", which are lists rather than several sentences.
 */
const IGNORED_LIST =
	/\b(ignore (?:any or all )?modifiers to)(?: (?:your|this) unit's| the following)?( until [^.:]*)?: ((?:(?:M|[BW]S|(?:hit|wound) rolls)(?:(?:\/| and )(?:[BW]S|(?:hit|wound) rolls))*(?:\. ?|$))+|[^.:;]*;[^.:]*(?:\. ?|$))/gi;
/** An enemy unit that can't have cover, which is only known to matter while this unit shoots at it. */
const NO_COVER =
	/(?:that|the selected) (?:enemy )?unit cannot have the benefit of cover/gi;
/** What rules do once the unit has shot, unlike "until this unit has shot", only helps the attacks that come after. */
export const AFTER_SHOOTING =
	/(?<!\buntil [^.:;]*)\b(?:has|have) shot\b|\bhit by\b|after resolving/i;

const THAT_UNIT = /\bthat unit\b/gi;
/** Mentions of units that aren't this one, which "that unit" could be, but not "a model in that unit". */
const OTHER_UNIT =
	/\b(?:an?|one|two|another|other|each|every|any|enemy|friendly|target|selected|those)(?: (?!(?:in|of|by|this|that)\b)[\w'/-]+){0,4} units?\b/i;

/** "Its melee weapons", where "it" is the last unit or model that the rule has named, unless it has just destroyed that. */
const ITS =
	/\bits (?=(?:melee |ranged )?(?:weapons?|attacks?)\b|toughness characteristic\b)/gi;
const NAMED =
	/\b(?<!\bdestroys (?:an )?)(?:(?<unit>this unit|(?:this model|the bearer)'s unit)|(?<model>this model|the bearer)|(?:an?|one|each|another|enemy|friendly|that) (?:(?!(?:time|this|that|the|in|of)\b)[\w'-]+ ){0,3}?(?:unit|model))\b/gi;

/**
 * Rewrites what rules say about other units in ways that include this one, so that they read like rules about this
 * unit: an aura that reaches it, a friendly unit that it can be, or an enemy unit that it attacks or that attacks it.
 * @param keywords Those of the unit, which it needs to be one of the friendly units.
 */
export function rewordForOwnUnit(
	description: string,
	keywords: string[] = [],
): string {
	const isAfterwards = AFTER_SHOOTING.test(description);
	const phase = readOnlyPhase(description);
	const reword = (text: string, rewording: Rewording[]) =>
		rewording.reduce(
			(reworded, [pattern, own]) =>
				reworded.replace(pattern, (words: string, ...rest) => {
					const last = rest.at(-1);
					const groups: Groups = typeof last === "object" ? last : {};
					return groups.names === undefined || isOneOf(keywords, groups)
						? fill(own, groups, phase)
						: words;
				}),
			text,
		);

	const known = OTHER_WORDS.reduce(
		(text, [pattern, known]) => text.replace(pattern, known),
		description,
	)
		.replace(LISTED_WEAPONS, (_, heading: string, list: string) =>
			list
				.trim()
				.split(/(?<=\.) /)
				.map((item) => `${heading} ${item}`)
				.join(" "),
		)
		.replace(
			IGNORED_LIST,
			(_, ignore: string, until = "", list = "") =>
				`${ignore} ${list.trim().replace(/\.$/, "").replace(/[.;] /g, ", ")}${until}. `,
		)
		.replace(
			NO_COVER,
			isAfterwards
				? "$&"
				: "the targets of this unit's ranged attacks cannot have the benefit of cover",
		);
	const own = reword(known, [
		...OWN_MODELS,
		...FRIENDLY,
		...(isAfterwards ? [] : FRIENDLY_ATTACKS),
	]);
	return resolveIts(
		reword(
			own.replace(THAT_UNIT, (words, offset: number) =>
				OTHER_UNIT.test(own.slice(0, offset)) ? words : "this unit",
			),
			ENEMY_ATTACKS,
		),
	);
}

type Groups = Record<string, string | undefined>;

function fill(
	own: string,
	{ rest = "", attack }: Groups,
	phase?: AttackType,
): string {
	return own
		.replace("$<rest>", () => rest.replace(THAT_UNIT, "this unit"))
		.replace("$<attack>", attack || (phase ? `${phase} ` : ""));
}

/** Whether a unit has the keywords that a rule asks for, and none of those that it excludes. */
function isOneOf(
	keywords: string[],
	{ names = "", excluded = "" }: Groups,
): boolean {
	const words = new Set(keywords.flatMap((keyword) => keyword.split(" ")));
	const hasAny = (names: string) =>
		names
			.toUpperCase()
			.replace(/\b(?:UNIT|MODEL)S?\b/g, "")
			.split(/ OR | AND |,|\//)
			.map((name) => name.trim().split(/ +/))
			.some((name) =>
				name.every((word) => words.has(word) || words.has(word.slice(0, -1))),
			);
	return hasAny(names) && !hasAny(excluded);
}

/** Says whose "its weapons" are, unless they're those of another unit. */
function resolveIts(text: string): string {
	return text.replace(ITS, (its, offset: number) => {
		const named = [...text.slice(0, offset).matchAll(NAMED)].at(-1);
		if (!named) return "this model's ";
		const { unit, model } = named.groups ?? {};
		if (unit) return "this unit's ";
		return model ? `${model.toLowerCase()}'s ` : its;
	});
}
