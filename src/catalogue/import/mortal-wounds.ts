import { isDice } from "@/simulation/dice";
import type { Condition, Effect } from "@/simulation/effects";
import type { Ability } from "../types";
import { NAMES } from "./keywords";
import { readNumber } from "./options";

type MortalWounds = Extract<Effect, { type: "mortalWounds" }>;

/** What a rule inflicts from a result of its dice on. */
interface Result {
	value: number;
	wounds: string;
}

/**
 * The dice that a rule rolls, as in "roll six D6", "roll one D6 for each model in this unit" or "for each model in this
 * unit engaged with that enemy unit, roll one D6". One for each enemy unit is one for the target, and what it rolls for
 * anything else can't be told.
 */
const MODELS =
	"models? in (?:your|this|the bearer's|this models?'?s?) unit(?: (?:that is )?(?:within Engagement Range of|engaged with|within \\d+\" of) [^,:.]*?(?:units?|it))?";
const DICE = new RegExp(
	[
		`\\bfor each (?<each>${MODELS}), (?:roll one D6|[^.]*\\. [^.]*, then roll one D6)`,
		"|\\broll(?:ing)? (?:",
		[
			`one D6 for each (?<models>${MODELS})`,
			"one D6 for each (?<part>[A-Z][A-Za-z ]+?) models? in (?:this|your) unit",
			"one D6 for each (?<targets>model) in that enemy unit",
			"one D6 for each of (?<wounds>this model's remaining wounds)",
			"a number of D6 equal to the (?<toughness>T) characteristic of that model",
			"(?<number>\\w+) D6(?! (?:for each (?!(?:other )?(?:enemy )?unit\\b)|equal to))",
		].join("|"),
		")",
	].join(""),
	"i",
);
/** Other dice for some units, as in "or roll six D6 instead if your unit is a MONSTER unit", which it can't tell. */
const OTHER_DICE = /,? or roll \w+ D6\b/i;

const AMOUNT = "(?<amount>one|\\d*D\\d(?:\\+\\d)?|\\d)";
const SUFFERS = `(?:that|the|one) (?:enemy )?unit(?: being rolled for| within Engagement Range of the bearer)? suffers ${AMOUNT} mortal wounds?`;
/** "On a 2-5, that enemy unit suffers D3 mortal wounds", or "for each 4+, that enemy unit suffers 1 mortal wound". */
const RESULT = new RegExp(
	`\\b(?:on an?|for each) (?<from>\\d)(?:-(?<to>\\d)|(?<open>\\+))?[,:]? ?${SUFFERS}`,
	"gi",
);
/** "On a 5+, the unit being rolled for is struck by spores", after which each such unit suffers the mortal wounds. */
const STRUCK = new RegExp(
	`\\bon a (?<from>\\d)\\+, the unit being rolled for is struck by .*? each unit struck by [a-z ]+ suffers ${AMOUNT} mortal wounds?`,
	"i",
);
/** "Select one visible enemy unit within 24" of this unit. That enemy unit suffers 2D3 mortal wounds." */
const CERTAIN = new RegExp(
	`\\bselect (?:up to )?one (?:visible |battle-shocked )?enemy unit[^.;]*[.;] ?${SUFFERS}`,
	"i",
);

/** "Adding 1 to the result if that unit is a VEHICLE", unlike what depends on something else than its keywords. */
const BONUS =
	/\badding (?<bonus>\d) to (?:the|each) result if (?:that (?:enemy )?unit|it) (?:is an? |can )(?<target>[A-Z][A-Z/ ]+)\b/;
/** "Adding 1 to the result if your unit includes Castellan Crowe", or "if that model is an ELECTRO-PRIEST". */
const OWN_BONUS = new RegExp(
	`\\b[Aa]dding (?<bonus>\\d) to (?:the|each) result if (?:that model|your unit) (?:(?:is an?|includes|has the) ${NAMES})?`,
	"u",
);
/** "Or 2D3 mortal wounds instead if it is a VEHICLE unit", or the same after "Or:". */
const INSTEAD = new RegExp(
	`,? or ${AMOUNT} mortal wounds instead if (?:it|that enemy unit) is an? (?<target>[A-Z][A-Z/ or]+) unit`,
);
const OTHERWISE = new RegExp(
	`\\bOr: If that enemy unit is an? (?<target>[A-Z][A-Z/ ]+) unit, that enemy unit suffers ${AMOUNT} mortal wounds`,
);

const MAXIMUM = /\(to a maximum of (\d+) mortal wounds/i;
/** "On a 1, this PSYKER's unit suffers D3 mortal wounds", or "for each 1, your unit suffers 1 mortal wound". */
const BACKFIRE = new RegExp(
	`\\b(?:on a|for each) 1, (?:your unit|th(?:is|at) PSYKER ?(?:'s unit| model)?) suffers ${AMOUNT} mortal wounds?`,
	"i",
);
/** What the unit suffers whatever it rolls. */
const COST = new RegExp(
	`\\bthen, your unit suffers ${AMOUNT} mortal wounds?`,
	"i",
);

/** "Select one enemy MONSTER/VEHICLE unit", or "one enemy unit (excluding MONSTERS and VEHICLES)". */
const ENEMY =
	/\b[Ss]elect (?:up to )?one (?:visible )?enemy (?:unit \(excluding (?<excluded>[^)]*)\)|(?<names>[A-Z][A-Z /]*(?: or [A-Z][A-Z /]*)?) unit\b)/;
/** The keywords that targets can have, out of those that a rule mentions. */
const TARGET =
	/\b(?:MONSTER|VEHICLE|INFANTRY|AIRCRAFT|CHARACTER|MOUNTED|TITANIC|FORTIFICATION|FLY)(?=S?\b)/g;

const PSYCHIC = /\bmortal wounds are (?:inflicted by a )?psychic attacks?\b/i;
const PRECISE = /\bas if they had the \[PRECISION\] ability\b/i;

/**
 * Reads the dice that a rule rolls for mortal wounds, and how many each inflicts. There are several effects if that
 * depends on the keywords of the target. Returns nothing if the rule is about anything that can't be told.
 * @param ownBonus What the unit adds to the dice.
 */
export function readMortalWounds(text: string, ownBonus = 0): MortalWounds[] {
	const dice = DICE.exec(text)?.groups;
	const struck = STRUCK.exec(text)?.groups;
	const certain = CERTAIN.exec(text)?.groups;
	const results = shift(
		struck
			? [toResult(struck)]
			: readResults(
					[...text.matchAll(RESULT)].map(({ groups }) => groups ?? {}),
				),
		ownBonus,
	);
	const count = dice ? readDice(dice) : 1;
	if (OTHER_DICE.test(text) || !count) return [];
	if (results.length === 0 || !dice) {
		return certain ? [createEffect(text, 1, [toResult(certain)])] : [];
	}

	const { bonus, target: better = "" } = BONUS.exec(text)?.groups ?? {};
	const instead = (INSTEAD.exec(text) ?? OTHERWISE.exec(text))?.groups;
	const keywords = readTarget(better || (instead?.target ?? ""));
	if (!keywords) return [createEffect(text, count, results)];

	const changed = instead
		? results.map((result) => ({ ...result, wounds: readAmount(instead) }))
		: shift(results, Number(bonus));
	return [
		createEffect(text, count, results, `NON-${keywords}`),
		createEffect(text, count, changed, keywords),
	];
}

/** Reads what some units add to the dice of a rule, if any do, and their keywords if that's what it depends on. */
export function readOwnBonus(text: string): { bonus: number; names?: string } {
	const { bonus = 0, names } = OWN_BONUS.exec(text)?.groups ?? {};
	return { bonus: Number(bonus), names };
}

/** @param target The keywords that the target needs, if not those that the text asks for. */
function createEffect(
	text: string,
	dice: MortalWounds["dice"],
	[first, ...more]: Result[],
	target = getTarget(text),
): MortalWounds {
	const { value = 7, wounds = "1" } = first ?? {};
	const max = MAXIMUM.exec(text)?.[1];
	const backfire = BACKFIRE.exec(text)?.groups;
	const cost = COST.exec(text)?.groups;
	const own = backfire ?? cost;
	const ownWounds = own && readAmount(own);
	const keywords: MortalWounds["keywords"] = [
		...(PSYCHIC.test(text) ? ["PSYCHIC" as const] : []),
		...(PRECISE.test(text) ? ["PRECISION" as const] : []),
	];
	return {
		type: "mortalWounds",
		value,
		dice,
		...(wounds !== "1" && { wounds }),
		...(more.length > 0 && { more }),
		...(max && { max: Number(max) }),
		...(own && { backfire: backfire ? 1 : 6 }),
		...(ownWounds && ownWounds !== "1" && { ownWounds }),
		...(keywords.length > 0 && { keywords }),
		...(target && { when: { target } }),
	};
}

/** Returns how many dice there are, or nothing if the number isn't known. */
function readDice({
	each,
	models,
	part,
	targets,
	wounds,
	toughness,
	number = "",
}: Record<string, string | undefined>): MortalWounds["dice"] | undefined {
	if (each || models) return "models";
	if (part) return "part";
	if (targets) return "targets";
	if (wounds) return "wounds";
	if (toughness) return "toughness";
	return readNumber(number) || undefined;
}

/** Reads what each result inflicts, unless some results in between or at the end inflict nothing. */
function readResults(groups: Record<string, string | undefined>[]): Result[] {
	let next: number | undefined;
	for (const { from, to, open } of groups) {
		if (next !== undefined && Number(from) !== next) return [];
		next = open ? 7 : Number(to ?? from) + 1;
	}
	return next === 7 ? groups.map(toResult) : [];
}

function toResult(groups: Record<string, string | undefined>): Result {
	return { value: Number(groups.from ?? 1), wounds: readAmount(groups) };
}

function readAmount({ amount = "" }: Record<string, string | undefined>) {
	const wounds = amount.toUpperCase();
	return isDice(wounds) ? wounds : "1";
}

/** What a bonus to the roll does to the results that each amount needs. */
function shift(results: Result[], bonus: number): Result[] {
	return results
		.map(({ value, wounds }) => ({ value: Math.max(1, value - bonus), wounds }))
		.filter(({ value }, index, all) => value !== all[index + 1]?.value);
}

function getTarget(text: string): string | undefined {
	const { excluded = "", names = "" } = ENEMY.exec(text)?.groups ?? {};
	const without = readTarget(excluded);
	return without ? `NON-${without}` : readTarget(names) || undefined;
}

/** Turns "MONSTERS and VEHICLES" into "MONSTER/VEHICLE". */
function readTarget(names: string): string {
	return [...new Set(names.toUpperCase().match(TARGET))].join("/");
}

/**
 * These rules only work because of what the enemy does, or for another enemy unit than the one that the unit has just
 * destroyed.
 */
const OTHER_TARGET =
	/\b(?:when|each time) (?:an|that|the) (?:enemy )?unit\b|\bopponent's (?:Movement|Shooting|Charge) phase\b|\bif this model was destroyed\b|\bwere destroyed by those attacks\b/i;
/** The player doesn't always use these, because the unit can only do so once or loses models. */
const PRICE =
	/\b(?:once|twice) per battle\b|\bth(?:is|at) (?:[a-z]+ )*model(?: in this unit)? is (?:then )?destroyed\b|\bselect one model in this unit to destroy\b/i;
const LEADING = /^While this model is leading a unit\b/i;
/** The only weapon that a rule is about, as in "each time you select a target for this model's Plagueburst mortar". */
const WEAPON =
	/\b(?:hit by an attack made by|a target for) this model's (?<weapon>[^,.]+?)(?: this phase)?(?=[,.])/i;

/** When a rule works, from the words of the rule. The first that fits counts. */
const TIMINGS: [RegExp, Condition, MortalWounds["after"]?][] = [
	[
		/\b(?:ends|makes) a Charge move\b/i,
		{ attack: "melee", situation: "charged" },
	],
	[/\bend of the Fight phase\b/i, { attack: "melee" }, "attacks"],
	[
		/\bin your Shooting phase, (?:just )?after\b.*\bhit by\b/i,
		{ attack: "ranged" },
		"hits",
	],
	[/\bstruck by\b/i, { attack: "ranged" }, "attacks"],
	[
		/(?<!opponent's )\bFight phase\b|\bselected to fight\b|\beach time th(?:is|e) (?:unit|model|bearer)(?:'s unit)? fights?\b/i,
		{ attack: "melee" },
	],
	[/\byour Shooting phase\b/i, { attack: "ranged" }],
];

/**
 * Reads an ability that inflicts mortal wounds on an enemy unit. Those of the Shooting, Charge and Fight phase go with
 * the attacks of the phase. The others, such as bombs that a unit drops while it moves, can go with any attack, and
 * the player has to switch them on.
 * @param name With its tags, such as "Eater Plague (Psychic)".
 */
export function readMortalWoundsAbility(
	name: string,
	description: string,
): Ability | undefined {
	if (OTHER_TARGET.test(description)) return undefined;

	const [, when, after] =
		TIMINGS.find(([pattern]) => pattern.test(description)) ?? [];
	const isPsychic = /\bpsychic\b/i.test(name);
	const effects = readMortalWounds(description).map(
		(effect): Effect => ({
			...effect,
			...(after && { after }),
			...(isPsychic && { keywords: ["PSYCHIC", ...(effect.keywords ?? [])] }),
			...((when || effect.when) && { when: { ...when, ...effect.when } }),
		}),
	);
	if (effects.length === 0) return undefined;

	const isOptional = !when || PRICE.test(`${name} ${description}`);
	const weapon = WEAPON.exec(description)?.groups?.weapon;
	return {
		name: name.replace(/ ?\(.*\)$/, ""),
		side: "attack",
		effects,
		...(LEADING.test(description) && { leading: true }),
		...(isOptional && { optional: true }),
		...(weapon && { weapon }),
	};
}
