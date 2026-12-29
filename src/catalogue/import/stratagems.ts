import type { Effect, LimitedRoll } from "@/simulation/effects";
import { parseKeyword } from "@/simulation/keywords";
import type { AttackType } from "@/simulation/types";
import { isFor } from "../keywords";
import type {
	Ability,
	Detachment,
	KeywordGrant,
	Stratagem,
	StratagemVersion,
	Unit,
	UnitAbility,
} from "../types";
import { readChoices } from "./abilities";
import { findSomeModels } from "./detachments";
import { EXCLUDING, NAMES, readKeywords, splitKeywords } from "./keywords";
import { readMortalWounds, readOwnBonus } from "./mortal-wounds";
import { markWeapons, type WeaponNames } from "./named-weapons";
import type { Row } from "./tables";
import { capitalise, toPlainText, toRuleName } from "./text";

/** What the datasheets have that stratagems can be about, which tells the words for it from others. */
export interface Known {
	/** The keywords of every unit, and their names, in upper case. */
	keywords: string[];
	weapons: WeaponNames;
}

/** Returns the keywords that units have for some names, or nothing if that isn't known for all of them. */
type ToKeywords = (names: string[]) => string[] | undefined;

/** "Select either the [LETHAL HITS] or [SUSTAINED HITS 1] ability." */
const SELECTION =
	/select (?:either )?(?:the )?(\[[^\]]+\]) or (?:the )?(\[[^\]]+\])(?: abilit(?:y|ies))?\. ?/i;
/**
 * "Select one of the following abilities, or select two of the following abilities if you removed an Aspect Shrine token
 * during this usage of this Stratagem: [IGNORES COVER], [LETHAL HITS], [SUSTAINED HITS 1]."
 */
const LONG_SELECTION =
	/\bselect one of the following abilities(?<two>, or select two of the following abilities if [^:]*)?: (?<names>\[[^\]]+\](?:, \[[^\]]+\])+)\. ?/i;

/**
 * The units in "One Drukhari or Harlequins unit from your army", "That GENESTEALER CULTS MOUNTED/VEHICLE unit" or "One
 * Astra Militarum and one GENESTEALER CULTS unit from your army".
 */
const TARGETS = new RegExp(
	`\\b(?!(?:An?|Any|One|That|Up) )${NAMES}(?= units?\\b| and one\\b)`,
	"gu",
);

/** The type of the stratagems that every army can use. Those of older editions have others. */
const CORE = "Core Stratagem";

/** A unit that is gone doesn't attack any more. */
const REMOVED = /\bremove your unit\b/i;
/** Units that are destroyed, or that the enemy moves past, aren't in a fight. */
const OUT_OF_FIGHT =
	/\bopponent's Movement phase\b|\bis destroyed\b|\bdestroys an? [^,.]*\bfrom your army\b/i;
/** Traps such as "when an enemy unit ends a move within range of that objective, roll one D6". */
const TRAP = /\benemy unit ends an? [^.:]*? within range of that objective\b/i;
/** What a stratagem is used after, if the unit has already attacked by then. */
const AFTERWARDS =
	/\bend of the Fight phase\b|\bhas (?:just )?(?:shot|fought)\b/i;
/** "Select one enemy unit hit by those attacks" */
const HIT = /\bhit by\b/i;
const HIT_UNIT = /[^.]*\bselect one enemy unit (?:that was )?hit by [^.]*\. /i;

/** How long a stratagem works, if that's longer than its phase. */
const FOR_TURN =
	/\buntil the end of (?:the turn|your next Fight phase|the next Fight phase)\b/i;
const FOR_ROUND =
	/\buntil the (?:start of your next (?:turn|[a-z]+ phase)|end of (?:the battle|your opponent's next turn))\b/i;

/**
 * "If it is a CALLIDUS ASSASSIN unit and it makes a Charge move as a result of this Stratagem, …", or "If it is an
 * Anhrathe unit, also select one enemy unit". What comes after is all that the stratagem does in a fight.
 */
const ONLY_FOR = new RegExp(
	`^.*\\b[Ii]f it is an? ${NAMES} unit(?: and it makes a (?<charge>Charge) move as a result of this Stratagem, |, also (?=select one enemy unit\\b))`,
	"u",
);

/**
 * The units that a stratagem is about, if it names them, and how it says so about a single one: "each time a model in
 * your WRAITH CONSTRUCT unit makes an attack", if the stratagem also targets a unit that helps it, "one of your ARMIGER
 * models", or "each time one of those CHAOS KNIGHTS units is selected to shoot".
 */
const HELPED = (
	[
		["\\bin your NAMES (?=unit\\b)", "in your "],
		["\\bone of your NAMES models\\b", "a model in your unit"],
		["\\bequipped by your NAMES models\\b", "equipped by models in your unit"],
		["\\bone of those NAMES units\\b", "your unit"],
		["\\bin those NAMES units\\b", "in your unit"],
		["\\byour selected NAMES units make\\b", "your unit makes"],
		[
			"\\bin an? NAMES unit from your army(?: that is not [^,.]*?)? (?=makes an attack\\b)",
			"in your unit ",
		],
		// An aura, which reaches the unit that has it.
		[
			'\\b[Ff]riendly NAMES units within \\d+" of (?:this|your) unit (?=can|have)',
			"your unit ",
		],
	] as const
).map(toPattern);
/** The enemy unit that a stratagem lets friendly units attack better. */
const FOE =
	"(?:that |the attacking unit\\b|the enemy unit that just destroyed |a marked unit\\b)";
/**
 * Friendly units that attack an enemy unit, which can be the one that the stratagem targets: "each time a friendly
 * TYRANIDS model makes an attack that targets that enemy unit", or "friendly DEATH COMPANY units' attacks that target
 * that unit".
 */
const HELPED_ATTACKS = (
	[
		[
			`\\ban? (?:friendly )?NAMES (?:unit|model)${EXCLUDING}(?: from your army)? (?=makes an? (?:ranged |melee )?attack that targets ${FOE})`,
			"a model in your unit ",
		],
		[
			`\\b[Ff]riendly NAMES units' (?=(?:ranged |melee )?attacks that target ${FOE})`,
			"your unit's ",
		],
		[
			"\\bequipped by friendly NAMES models (?=have\\b)",
			"equipped by models in your unit ",
		],
		[
			"\\beach time an? NAMES unit from your army selects that enemy unit as the target of any ranged attacks, you can re-roll the dice to determine how many attacks a weapon equipped by a model in that unit makes",
			"your unit's ranged attacks can re-roll rolls to determine the A of a weapon",
		],
	] as const
).map(toPattern);

/** Any unit of the army that a stratagem can help, as in "select one friendly World Eaters unit within 6\" of your unit". */
const FRIENDS = [
	new RegExp(`\\b[Ff]riendly ${NAMES} (?:units?|models?)\\b`, "gu"),
	new RegExp(
		`\\b[Aa]n? ${NAMES} (?:unit|model)${EXCLUDING} from your army\\b`,
		"gu",
	),
];

function toPattern([words, own]: readonly [string, string]): [RegExp, string] {
	return [new RegExp(words.replace("NAMES", NAMES), "gu"), own];
}

/** "Roll one D6 for each WRAITHBLADES model in your unit", which only rolls for those models. */
const MODEL_DICE = new RegExp(
	`\\broll one D6 for each (?:${NAMES} )?models? in your unit[^:]*`,
	"u",
);
/** Other dice for some units, as in "or roll six D6 instead if your unit is a MONSTER unit". */
const OTHER_DICE = new RegExp(
	`,? or (?<dice>roll \\w+ D6)(?: instead)? if your unit (?:is an?|has the) ${NAMES} (?:keyword|unit)\\b`,
	"gu",
);

/**
 * "The Attacks characteristic of any armoured Feet melee weapons equipped by your model is 8, the Attacks
 * characteristic of any titanic Feet …, and improve the Armour Penetration characteristic of those weapons by 1."
 */
const NEW_ATTACKS =
	/\bthe Attacks characteristic of any (?<weapon>[a-z ]+) melee weapons equipped by your model is (?<attacks>\d+)/gi;
const THOSE_WEAPONS =
	/\bimprove the Armour Penetration characteristic of those weapons by (\d)/i;
/** "Select one of the following effects: …. Until the start of your next turn, your unit has the benefit of that effect." */
const LIST = /^Select one of the following effects: (.*\.) Until the [^.]*\.$/i;

/** What "You re-roll that roll" can be about, by the words for it in what the stratagem is used after. */
const THAT_ROLL = /^you re-roll that roll\b/i;
const ROLLS: [RegExp, LimitedRoll][] = [
	[/\bnumber of attacks\b/i, "attacks"],
	[/\bhit roll\b/i, "hit"],
	[/\bwound roll\b/i, "wound"],
	[/\bdamage roll\b/i, "damage"],
	[/\bsave roll\b/i, "save"],
];

/**
 * Changes to the abilities of a weapon, as in "+1 to the value of that [RAPID FIRE]", and those that end "while your
 * unit has not already inflicted 6 wounds", which a fight doesn't keep count of.
 */
const UNKNOWN = /\bto the value of\b|\bhas not already inflicted\b/i;

/** A unit that has to be engaged, or mustn't be, as in "that is not within Engagement Range of one or more enemy units". */
const ENGAGED =
	/\bfriendly (?<un>un)?engaged\b|\bthat is (?<not>not )?within Engagement Range of one or more enemy units\b/i;

/**
 * What only changes the attacks of the enemy unit that a stratagem is used against: "until that enemy unit has
 * attacked", "each time a model in that enemy unit makes an attack" or "that unit's attacks have".
 */
const AGAINST_ONE =
	/\buntil (?:that|the attacking)(?: enemy)? unit has (?:attacked|finished making its attacks)\b|\ba model in that(?: enemy)? unit makes an attack\b|\bweapons equipped by models in the attacking unit have\b|\bthat(?: enemy)? unit's (?:melee |ranged )?attacks have\b/i;
/** "Each time an enemy unit within 9\" of your unit is selected to shoot", which can be any number of them. */
const AGAINST_EACH = /\beach time an enemy unit\b/i;

/** "Select one CHARACTER model in your unit. Until the end of the phase, that model's melee weapons have …" */
const CHARACTER = /\bselect one CHARACTER model in your unit\. /i;

/**
 * Changes the words of a stratagem into those of a datasheet ability, where the unit that it targets is
 * "this unit". Several units, or the models of a unit with a keyword, are the unit in the fight.
 */
const REWORDING: [RegExp, string][] = [
	[/\(e\.g\.[^)]*\)/g, ""],
	[
		/\b(?:until the end of the (?:phase|turn|battle(?: round)?)|until the start of your next (?:turn|[a-z]+ phase)|until the end of your next fight phase|in addition),? ?/gi,
		"",
	],
	[/\bgreaterthan\b/g, "greater than"],
	[/\b(targets an?) visible /gi, "$1 "],
	// Those of weapons with an ability, such as "ranged weapons (excluding Blast weapons)", are known.
	[
		/\b(models?|weapons|attacks) \(excluding (?!\[?(?:blast|devastating wounds)\]? (?:weapons|attacks)\))[^)]*\)/gi,
		"$1",
	],
	// Attacks of enemy models, which don't target the unit, such as "that enemy model's attacks".
	[
		/[^.]*\benemy (?:model|unit)(?:'s|s') (?:melee |ranged )?attacks\b(?! have \[HAZARDOUS\])[^.]*\.?/gi,
		"",
	],
	[
		/\b(?:all )?((?:melee |ranged |psychic )?)weapons equipped by models in the attacking unit have\b/gi,
		"$1attacks that target your unit have",
	],
	[
		/\byour unit is treated as containing fewer than five models for the purpose of the \[BLAST\] ability/gi,
		"attacks that target your unit do not have [BLAST]",
	],
	[/\b(attack that targets) that ([A-Z]{3,}) unit\b/g, "$1 a $2 unit"],
	// Damage 0 for an attack whose saving throw failed, which the player selects with fast dice rolling.
	[
		/^(change the damage characteristic of that attack to 0)(?=.*\bfailed a saving throw\b)/is,
		"After a saving throw is failed for your unit, you can $1",
	],
	// What only applies to some attacks of the unit, which are left out.
	[
		/(?:,? and )?(?:the )?feel no pain \d\+(?: ability)? against (?!mortal wounds|psychic|attacks with an unmodified Damage)[^.]*/gi,
		"",
	],
	[
		/\b(?<!\brapid )(?!(?:ranged|melee|psychic|torrent|blast|melta|those|these|the|all|its|their|your|such|both|other|and|of|by|with)\b)(?![\w-]+'s\b)[a-z][\w'-]*[ -]weapons? (?=equipped by|have)/gi,
		"weapons of other friendly units ",
	],
	[/\[IGNORE COVER\]/g, "[IGNORES COVER]"],
	[
		/\bre-roll: One hit roll\. One wound roll\. One damage roll\b/gi,
		"re-roll one hit roll, one wound roll and one damage roll",
	],
	// Stronger effects for some units, which become a sentence of their own.
	[/,? and,? if /gi, ". If "],
	// What a stratagem does for some of the weapons, and for every attack.
	[/(?<=\(excluding \[[^\]]+\] weapons\)[^.]*), and (?=each time )/gi, ". "],
	[/,? or the (\[[^\]]+\])(?: ability)? if ([^.]*)/gi, ". If $2, $1 instead"],
	[/,? or,? ([^.]*?) instead if ([^.]*)/gi, ". If $2, $1 instead"],
	[
		/\beach time an? (?:enemy model|model in that enemy unit) makes an? (melee |ranged )?attack(?: that targets your unit)?/gi,
		"each time a $1attack targets your unit",
	],
	[/\b(models?) from your unit\b/gi, "$1 in your unit"],
	[/\bequipped by your models\b/gi, "equipped by models in your unit"],
	// Only some places count, which the player judges by using the stratagem.
	[
		/\b(models in your unit) that are (?:wholly )?within [^.,]*? (?=have\b)/gi,
		"$1 ",
	],
	[/\byour units'/gi, "your unit's"],
	[/\bboth of those units have\b/gi, "your unit has"],
	[/\bsuch a model\b/gi, "a model in your unit"],
	[
		/\byour (?:[A-Z]+ )?unit is ([a-z]+)\. While a unit is \1, it\b/g,
		"your unit",
	],
	[
		/\byour unit is eligible to shoot in a turn in which it Fell Back and you\b/gi,
		"your unit",
	],
	[
		/\ba model in your unit targets that ([A-Z]+ unit), its weapons have\b/g,
		"a model in your unit makes an attack that targets a $1, that attack has",
	],
	// Smoke, which also hides the units behind it.
	[
		/\b(?:each time|when) an attack targets either your (?:[A-Z]+ )?unit, or [^,]*, the target has the benefit of cover against that attack/gi,
		"your unit has the benefit of cover",
	],
	[
		/\b(models? in|weapons equipped by models in) (?:one of |each of |both of |either of |any of )?(?:those|your|your selected|those selected) units(?: from your army)?/gi,
		"$1 your unit",
	],
	[/\btargets (?:one of )?those units from your army\b/gi, "targets your unit"],
	[
		/\b(melee |ranged )?attacks made by (?:models in )?your unit\b/gi,
		"your unit's $1attacks",
	],
];

/**
 * Reads the core stratagems and those of these detachments that change a fight, and what they do. Their ids put them in
 * the order of the rulebooks, unlike the rows.
 */
export function importStratagems(
	rows: Row<"Stratagems">[],
	detachments: Detachment[],
	known?: Known,
): Stratagem[] {
	const grants = new Map(detachments.map(({ id, grants }) => [id, grants]));
	const stratagems = rows.flatMap((row): Stratagem | [] => {
		const { id, type, detachment_id: detachment } = row;
		const isCore = !detachment && type === CORE;
		if (!id || !(isCore || (detachment && grants.has(detachment)))) return [];

		const stratagem = readStratagem(row, known, grants.get(detachment ?? ""));
		if (stratagem.attacks.length === 0 || stratagem.versions.length === 0) {
			return [];
		}
		const keywords = isCore ? readTargets(row) : [];
		return {
			id,
			...(detachment && { detachment }),
			...(keywords.length > 0 && { keywords }),
			...stratagem,
		};
	});
	return stratagems.sort((a, b) => a.id.localeCompare(b.id));
}

/** Reads the keywords of the units that a stratagem can target, each of which is enough. Empty if it names none. */
export function readTargets({ description = "" }: Row<"Stratagems">): string[] {
	const target = toPlainText(description)
		.match(/TARGET:(.*?)(?:EFFECT:|$)/)?.[1]
		?.replace(/ ?\(excluding [^)]*\)/g, "");
	return [...(target ?? "").matchAll(TARGETS)].flatMap(({ groups }) =>
		splitKeywords(groups?.names ?? ""),
	);
}

/**
 * Links the stratagems of detachments to the units of their army that they help without targeting them, as in "friendly
 * TYRANIDS units' attacks that target that enemy unit". The export only links them to the units that they target.
 */
export function linkHelped(
	units: Unit[],
	detachments: Detachment[],
	stratagems: Stratagem[],
	rows: Row<"Stratagems">[],
): Unit[] {
	const armies = new Map(detachments.map(({ id, army }) => [id, army]));
	const texts = new Map(
		rows.map(({ id = "", description = "" }) => [id, toPlainText(description)]),
	);
	const helping = stratagems.filter(({ id, keywords = [] }) => {
		const text = texts.get(id) ?? "";
		return FRIENDS.some((pattern) =>
			[...text.matchAll(pattern)].some(({ groups }) =>
				splitKeywords(groups?.names ?? "").some((name) =>
					keywords.includes(name),
				),
			),
		);
	});
	return units.map((unit) => {
		const helped = helping.filter(
			(stratagem) =>
				unit.armies.includes(armies.get(stratagem.detachment ?? "") ?? "") &&
				isFor(stratagem, unit.keywords),
		);
		const ids = [...unit.stratagems, ...helped.map(({ id }) => id)];
		return { ...unit, stratagems: [...new Set(ids)] };
	});
}

/**
 * Returns the keywords that datasheets have for the names that a stratagem uses, which can be a keyword that only its
 * detachment gives to some of them, such as KILLER.
 */
function findKeywords(
	names: string[],
	known: string[],
	grants: KeywordGrant[],
): string[] | undefined {
	const found = names.map((name) => {
		const given = grants.filter(({ keyword }) => keyword === name);
		// The player decides which units have those, or it isn't clear from a list of keywords.
		if (given.some(({ selected, excluded }) => selected || excluded)) return [];
		return [
			...(isFor({ keywords: [name] }, known) ? [name] : []),
			...given.flatMap(({ keywords = [] }) => keywords),
		];
	});
	return found.length > 0 && found.every(({ length }) => length > 0)
		? [...new Set(found.flat())]
		: undefined;
}

/**
 * Reads what a stratagem does in a fight.
 * @param grants The keywords that its detachment gives to units.
 */
export function readStratagem(
	row: Row<"Stratagems">,
	known: Known = { keywords: [], weapons: new Map() },
	grants: KeywordGrant[] = [],
): Omit<Stratagem, "id" | "detachment"> {
	const name = toRuleName(row.name ?? "");
	const phase = row.phase ?? "";
	const cp = Number.parseInt(row.cp_cost ?? "", 10) || 0;
	const { when, target, effect } = splitStratagem(row);

	const turn = readTurn(row.turn ?? "");
	const toKeywords: ToKeywords = (names) =>
		findKeywords(names, known.keywords, grants);
	const only = ONLY_FOR.exec(effect)?.groups;
	const helped = findHelped(effect.replace(ONLY_FOR, ""));
	const names = only ? splitKeywords(only.names ?? "") : helped.names;
	// Units that only its detachment has a name for are linked to the stratagem if it targets them.
	const targets = readTargets(row);
	const named =
		toKeywords(names) ??
		[...new Set(names)].filter((name) => !targets.includes(name));
	const keywords = named.length > 0 && {
		keywords: named,
		...(helped.excluded && { excluded: helped.excluded }),
	};

	const inflicted = readInflicted(name, when, effect, cp, toKeywords);
	const isShooting = /^shooting phase$/i.test(phase);
	if (inflicted.length > 0) {
		const isCharge = /charge/i.test(phase);
		return {
			name,
			turn,
			// Mortal wounds of earlier phases come before the attacks of either kind.
			attacks: isCharge
				? ["melee"]
				: /command|movement/i.test(phase)
					? ["ranged", "melee"]
					: readAttacks(phase),
			...(isCharge && turn === "own" && { charged: true }),
			...(isShooting && readEngaged(target, inflicted)),
			...keywords,
			versions: inflicted,
		};
	}

	const forCharacter = CHARACTER.test(effect);
	const newAttacks = readNewAttacks(name, effect);
	const versions = THAT_ROLL.test(effect)
		? [{ cp, abilities: readThatRoll(name, when) }]
		: newAttacks.length > 0
			? [{ cp, abilities: newAttacks }]
			: readVersions(
					name,
					markWeapons(
						forCharacter
							? helped.text
									.replace(CHARACTER, "")
									.replace(/\bthat model's\b/gi, "your unit's")
							: helped.text,
						known.weapons,
					),
					cp,
					toKeywords,
				);
	return {
		name,
		...readUse(phase, turn, when, effect),
		...(only?.charge && { charged: true }),
		...(isShooting && readEngaged(target, versions)),
		...(isAgainstOne(effect, versions) && { againstOne: true }),
		...keywords,
		...(forCharacter && { forCharacter }),
		versions,
	};
}

/** The parts of a stratagem: when it's used, which unit it targets, with when, and what it does. */
export function splitStratagem({ description = "" }: Row<"Stratagems">) {
	const text = toPlainText(description);
	return {
		when: text.match(/WHEN:(.*?)TARGET:/)?.[1] ?? "",
		target: text.split("EFFECT:")[0] ?? "",
		effect: text.match(/EFFECT:(.*?)(?:RESTRICTIONS:|$)/)?.[1]?.trim() ?? "",
	};
}

/** Finds the units that a stratagem helps, if it names them, and calls them "your unit", whichever one it targets. */
function findHelped(effect: string): {
	names: string[];
	excluded?: string[];
	text: string;
} {
	const find = (patterns: [RegExp, string][]) =>
		patterns.flatMap(([pattern]) =>
			[...effect.matchAll(pattern)].map(({ groups }) => groups),
		);
	const others = find(HELPED_ATTACKS);
	const units = [...find(HELPED), ...others];
	const { excluded } = readKeywords(
		"",
		units.flatMap((groups) => groups?.excluded ?? []).join("/"),
	);
	return {
		names: splitKeywords(units.map((groups) => groups?.names).join("/")),
		...(excluded && { excluded }),
		text: [...HELPED, ...HELPED_ATTACKS].reduce(
			(text, [pattern, own]) => text.replace(pattern, own),
			// Those units attack after the one that it targets, so what that has hit doesn't matter to them.
			others.length > 0
				? effect.replace(HIT_UNIT, "Select one enemy unit. ")
				: effect,
		),
	};
}

/** What a stratagem does besides its usual effect, for some kinds of units or once something is true. */
interface Upgrade {
	/** The keywords that the unit needs one of. */
	kind?: string[];
	/** Whether that's all it needs, so that such units always have it. */
	isCertain: boolean;
	abilities: UnitAbility[];
}

/** Returns the version for every unit, or every one whose kind doesn't have a better one, and those with upgrades. */
function toVersions(
	cp: number,
	base: UnitAbility[],
	upgrades: Upgrade[],
): StratagemVersion[] {
	const excluded = upgrades.flatMap(({ kind, isCertain }) =>
		isCertain && kind ? kind : [],
	);
	return [
		{ cp, ...(excluded.length > 0 && { excluded }), abilities: base },
		...upgrades.map(({ kind, abilities }) => ({
			cp,
			...(kind && { keywords: kind }),
			abilities,
		})),
	].filter(({ abilities }) => abilities.length > 0);
}

/**
 * Reads the mortal wounds that a stratagem inflicts on an enemy unit. There are versions for the units that roll other
 * dice, such as monsters, or add to them, such as those with Castellan Crowe.
 */
function readInflicted(
	name: string,
	when: string,
	effect: string,
	cp: number,
	toKeywords: ToKeywords,
): StratagemVersion[] {
	if ([REMOVED, TRAP].some((pattern) => pattern.test(effect))) return [];
	if (OUT_OF_FIGHT.test(when)) return [];
	const after = AFTERWARDS.test(when)
		? HIT.test(effect)
			? "hits"
			: "attacks"
		: undefined;
	const read = (text: string, bonus = 0): UnitAbility[] => {
		const effects = readMortalWounds(text, bonus).map(
			(inflicted): Effect => ({ ...inflicted, ...(after && { after }) }),
		);
		const { names = "" } = MODEL_DICE.exec(text)?.groups ?? {};
		const keywords = toKeywords(splitKeywords(names));
		return effects.length > 0
			? [
					{
						name,
						side: "attack",
						effects,
						...(keywords && { keywords, models: true }),
					},
				]
			: [];
	};

	const text = effect.replace(OTHER_DICE, "");
	const others = [...effect.matchAll(OTHER_DICE)].flatMap(
		({ groups: { names = "", dice = "" } = {} }): Upgrade | [] => {
			const kind = toKeywords(splitKeywords(names));
			const abilities = read(text.replace(MODEL_DICE, dice));
			return kind ? { kind, isCertain: true, abilities } : [];
		},
	);
	const { bonus, names = "" } = readOwnBonus(text);
	if (bonus > 0) {
		const kind = toKeywords(splitKeywords(names));
		others.push({ kind, isCertain: true, abilities: read(text, bonus) });
	}
	return toVersions(cp, read(text), others);
}

/** Reads what a stratagem does for weapons that it names, such as the feet of Knights. */
function readNewAttacks(name: string, effect: string): Ability[] {
	const ap = THOSE_WEAPONS.exec(effect)?.[1];
	const when = { attack: "melee" } as const;
	return [...effect.matchAll(NEW_ATTACKS)].map(({ groups }) => ({
		name,
		side: "attack",
		effects: [
			{ type: "newAttacks", value: Number(groups?.attacks), when },
			...(ap ? [{ type: "ap" as const, value: Number(ap), when }] : []),
		],
		weapon: capitalise((groups?.weapon ?? "").toLowerCase()),
	}));
}

/** Reads which rolls a stratagem can re-roll one of. Those to save are the defender's, and the others the attacker's. */
function readThatRoll(name: string, when: string): Ability[] {
	const rolls = ROLLS.flatMap(([pattern, roll]) =>
		pattern.test(when) ? roll : [],
	);
	const sides: [Ability["side"], LimitedRoll[]][] = [
		["attack", rolls.filter((roll) => roll !== "save")],
		["defence", rolls.filter((roll) => roll === "save")],
	];
	return sides.flatMap(([side, rolls]): Ability | [] =>
		rolls.length > 0
			? { name, side, effects: [{ type: "limitedReroll", value: 1, rolls }] }
			: [],
	);
}

/**
 * Reads whether the unit that a stratagem targets has to be engaged, or can't be. One that only gives its weapons
 * [CLOSE-QUARTERS] does nothing for other units, even if it doesn't say so.
 */
function readEngaged(
	target: string,
	versions: StratagemVersion[],
): Pick<Stratagem, "engaged"> {
	const { un, not } = ENGAGED.exec(target)?.groups ?? {};
	if (ENGAGED.test(target)) return { engaged: !un && !not };

	const effects = versions.flatMap(({ abilities }) =>
		abilities.flatMap((ability) => ability.effects),
	);
	const isForCloseQuarters =
		effects.length > 0 &&
		effects.every(
			(effect) =>
				effect.type === "keyword" &&
				parseKeyword(effect.value)?.name === "CLOSE-QUARTERS",
		);
	return isForCloseQuarters ? { engaged: true } : {};
}

/** Whether a stratagem that protects a unit does so against one enemy unit, and not against the next ones. */
function isAgainstOne(effect: string, versions: StratagemVersion[]): boolean {
	return (
		AGAINST_ONE.test(effect) &&
		!AGAINST_EACH.test(effect) &&
		versions.some(({ abilities }) =>
			abilities.some(({ side }) => side === "defence"),
		)
	);
}

function readTurn(turn: string): Stratagem["turn"] {
	if (/^your/i.test(turn)) return "own";
	if (/^opponent/i.test(turn)) return "opponent";
	return "either";
}

/**
 * Reads in whose turn a stratagem changes attacks, and which. What's used before units attack only counts if it lasts
 * until they do: those of the Command and Movement phases for every attack, and those of the Charge phase for fights.
 */
function readUse(
	phase: string,
	turn: Stratagem["turn"],
	when: string,
	effect: string,
): Pick<Stratagem, "turn" | "attacks"> {
	const use = { turn, attacks: readAttacks(phase) };
	const isLong = FOR_ROUND.test(effect);
	// Once the unit has shot, what lasts until its next turn is for the attacks of the enemy.
	if (isLong && AFTERWARDS.test(when)) {
		return { turn: "either", attacks: ["ranged", "melee"] };
	}
	if (use.attacks.length > 0 || !(isLong || FOR_TURN.test(effect))) return use;
	return {
		turn: isLong ? "either" : use.turn,
		attacks: /charge/i.test(phase) && !isLong ? ["melee"] : ["ranged", "melee"],
	};
}

function readAttacks(phase: string): AttackType[] {
	const isAny = /any phase/i.test(phase);
	return [
		...(isAny || /shooting/i.test(phase) ? ["ranged" as const] : []),
		...(isAny || /fight/i.test(phase) ? ["melee" as const] : []),
	];
}

function readVersions(
	name: string,
	effect: string,
	cp: number,
	toKeywords: ToKeywords,
): StratagemVersion[] {
	const versions = new Map<string, StratagemVersion>();
	for (const { text, extra } of getAlternatives(effect)) {
		// "CULT MECHANICUS models in your unit", which aren't those of every character that can join it.
		const { some, rest } = findSomeModels(reword(text));
		const keywords = toKeywords(some?.keywords ?? []);
		for (const version of readAlternative(name, rest, cp + extra, toKeywords)) {
			const abilities = version.abilities.map((ability) => ({
				...ability,
				...(keywords && { keywords, models: true }),
			}));
			const key = JSON.stringify({ ...version, cp: 0 });
			if (!versions.has(key)) versions.set(key, { ...version, abilities });
		}
	}
	return [...versions.values()];
}

/** Splits an effect into the alternatives that the player chooses from, and what each costs extra. */
function getAlternatives(effect: string): { text: string; extra: number }[] {
	const [selection, ...keywords] =
		effect.match(SELECTION) ?? readLongSelection(effect);
	if (selection) {
		const rest = effect.replace(selection, "");
		return keywords.flatMap((keyword) =>
			getAlternatives(
				rest.replace(/the selected abilit(y|ies)/gi, `the ${keyword} abilit$1`),
			),
		);
	}

	const list = LIST.exec(effect)?.[1];
	if (list) {
		return list.split(/(?<=\.) /).map((text) => ({ text, extra: 0 }));
	}

	const [first = "", ...others] = effect.split(/ ?(?:\+(\d+) ?CP )?\bOr: ?/);
	// Alternatives can continue the start of the first one, as in "Your unit's attacks have: [LETHAL
	// HITS]. Or: [SUSTAINED HITS 1]."
	const heading = first.match(/^[^.]*?:/)?.[0] ?? "";
	const alternatives = [{ text: first, extra: 0 }];
	for (let index = 0; index < others.length; index += 2) {
		alternatives.push({
			text: `${heading} ${others[index + 1] ?? ""}`,
			extra: Number(others[index] ?? 0),
		});
	}
	return alternatives.filter(({ text }) => !UNKNOWN.test(text));
}

/**
 * Finds the sentence that lets the player select one or two of several abilities, which comes first, and what can be
 * selected.
 */
function readLongSelection(effect: string): string[] {
	const [sentence, two] = LONG_SELECTION.exec(effect) ?? [];
	if (!sentence) return [];
	const names = sentence.match(/\[[^\]]+\]/g) ?? [];
	const pairs = names.flatMap((name, index) =>
		names.slice(index + 1).map((other) => `${name} and ${other}`),
	);
	return [sentence, ...names, ...(two ? pairs : [])];
}

function reword(text: string): string {
	return REWORDING.reduce(
		(reworded, [pattern, replacement]) =>
			reworded.replace(pattern, replacement),
		text,
	).replace(
		/\b([Yy])our (unit|model)\b/g,
		(_, y: string, noun: string) => `${y === "Y" ? "T" : "t"}his ${noun}`,
	);
}

/**
 * Returns the version that always applies, and stronger versions for some kinds of units, as in "if your unit has the
 * KHORNE keyword", or for conditions that the player has to judge, such as "if your unit is below its Starting
 * Strength".
 */
function readAlternative(
	name: string,
	text: string,
	cp: number,
	toKeywords: ToKeywords,
): StratagemVersion[] {
	const choices = readChoices(name, text, undefined, (keyword) =>
		Boolean(toKeywords([keyword])),
	);
	// The first effect can also depend on such a condition, which the player judges by using it.
	const first = choices[0]?.choice ?? 0;
	const base: Ability[] = [];
	const upgrades = new Map<string, Upgrade>();
	for (const { choice, kind: names = [], ability } of choices) {
		const { single, leading, optional, ...own } = ability;
		if (leading) continue;
		const isCertain = choice === 0 || choice === first;
		if (isCertain && names.length === 0) {
			base.push(own);
			continue;
		}
		const key = [isCertain ? 0 : choice, ...names].join();
		const { abilities = [] } = upgrades.get(key) ?? {};
		upgrades.set(key, {
			kind: toKeywords(names),
			isCertain,
			abilities: [...abilities, own],
		});
	}
	return toVersions(
		cp,
		base,
		[...upgrades.values()].map(({ abilities, ...upgrade }) => ({
			...upgrade,
			abilities: strengthen(base, abilities),
		})),
	);
}

/** Adds the effects of an upgrade to those of the base version, which replace those of the same kind. */
function strengthen(base: Ability[], upgrade: Ability[]): Ability[] {
	const replaced = new Set(
		upgrade.flatMap(({ side, effects }) =>
			effects.map((effect) => getKind(side, effect)),
		),
	);
	return [
		...base.map((ability) => ({
			...ability,
			effects: ability.effects.filter(
				(effect) => !replaced.has(getKind(ability.side, effect)),
			),
		})),
		...upgrade,
	].filter(({ effects }) => effects.length > 0);
}

/** Re-rolls of 1 and re-rolls of every roll are of the same kind, as are Sustained Hits 1 and 2. */
function getKind(side: Ability["side"], effect: Effect): string {
	const kind =
		effect.type === "keyword"
			? (parseKeyword(effect.value)?.name ?? effect.value)
			: effect.type;
	return [side, kind, JSON.stringify(effect.when ?? {})].join();
}
