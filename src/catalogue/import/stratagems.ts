import type { Effect, LimitedRoll } from "@/simulation/effects";
import { parseKeyword } from "@/simulation/keywords";
import type { AttackType } from "@/simulation/types";
import type {
	Ability,
	Detachment,
	Stratagem,
	StratagemVersion,
} from "../types";
import { readChoices } from "./abilities";
import { NAMES, splitKeywords } from "./keywords";
import { readNumber } from "./options";
import { toKeywords } from "./phrases";
import type { Row } from "./tables";
import { toPlainText, toRuleName } from "./text";

/** "Select either the [LETHAL HITS] or [SUSTAINED HITS 1] ability." */
const SELECTION =
	/select (?:either )?(?:the )?(\[[^\]]+\]) or (?:the )?(\[[^\]]+\])(?: abilit(?:y|ies))?\. ?/i;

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

/**
 * "Roll six D6: for each 4+, that enemy unit suffers 1 mortal wound", with that many dice, one for each model of the
 * unit, or one for each point of a model's Toughness.
 */
const MORTAL_WOUNDS = new RegExp(
	[
		"\\broll (?:one D6 for each (?<models>model) in your unit(?: (?:that is within Engagement Range of|engaged with) that enemy unit)?",
		"|a number of D6 equal to the (?<toughness>T) characteristic of that model",
		"|(?<number>\\w+) D6)",
		": (?:for each (?<backfire>\\d), your unit suffers 1 mortal wound; )?",
		"for each (?<roll>\\d)\\+, that enemy unit suffers (?:1|one) mortal wound",
		"(?: \\(to a maximum of (?<max>\\d+) mortal wounds)?",
	].join(""),
	"i",
);
/** "Select one enemy MONSTER/VEHICLE unit", or "one enemy unit (excluding MONSTERS and VEHICLES)". */
const ENEMY =
	/\b[Ss]elect one (?:visible )?enemy (?:unit \(excluding (?<excluded>[^)]*)\)|(?<names>[A-Z][A-Z /]*) unit\b)/;
/** A unit that is gone doesn't attack any more. */
const REMOVED = /\bremove your unit\b/i;

/** What "You re-roll that roll" can be about, by the words for it in what the stratagem is used after. */
const THAT_ROLL = /^you re-roll that roll\b/i;
const ROLLS: [RegExp, LimitedRoll][] = [
	[/\bnumber of attacks\b/i, "attacks"],
	[/\bhit roll\b/i, "hit"],
	[/\bwound roll\b/i, "wound"],
	[/\bdamage roll\b/i, "damage"],
	[/\bsave roll\b/i, "save"],
];

/** "Select one CHARACTER model in your unit. Until the end of the phase, that model's melee weapons have …" */
const CHARACTER = /\bselect one CHARACTER model in your unit\. /i;

/**
 * Changes the words of a stratagem into those of a datasheet ability, where the unit that it targets is
 * "this unit". Several units, or the models of a unit with a keyword, are the unit in the fight.
 */
const REWORDING: [RegExp, string][] = [
	[/\(e\.g\.[^)]*\)/g, ""],
	[/\b(?:until the end of the (?:phase|turn|battle)|in addition),? ?/gi, ""],
	[/\bgreaterthan\b/g, "greater than"],
	[/\b(targets an?) visible /gi, "$1 "],
	[/\b(models?|weapons|attacks) \(excluding [^)]*\)/gi, "$1"],
	// Attacks of enemy models, which don't target the unit, such as "that enemy model's attacks".
	[
		/[^.]*\benemy (?:model|unit)(?:'s|s') (?:melee |ranged )?attacks\b[^.]*\.?/gi,
		"",
	],
	// Damage 0 for an attack whose saving throw failed, which the player selects with fast dice rolling.
	[
		/^(change the damage characteristic of that attack to 0)(?=.*\bfailed a saving throw\b)/is,
		"After a saving throw is failed for your unit, you can $1",
	],
	// What only applies to some attacks of the unit, which are left out.
	[/\bon an? critical (?:hit|wound), [^.]*/gi, ""],
	[
		/(?:,? and )?(?:the )?feel no pain \d\+(?: ability)? against (?!mortal wounds|psychic)[^.]*/gi,
		"",
	],
	[
		/\b(?!(?:ranged|melee|psychic|those|these|the|all|its|their|your|such|both|other|and|of|by|with)\b)(?![\w-]+'s\b)[a-z][\w'-]*[ -]weapons? (?=equipped by|have)/gi,
		"weapons of other friendly units ",
	],
	// Stronger effects for some units, which become a sentence of their own.
	[/,? and,? if /gi, ". If "],
	[/,? or the (\[[^\]]+\])(?: ability)? if ([^.]*)/gi, ". If $2, $1 instead"],
	[/,? or,? ([^.]*?) instead if ([^.]*)/gi, ". If $2, $1 instead"],
	[
		/\beach time an? (?:enemy model|model in that enemy unit) makes an? (melee |ranged )?attack(?: that targets your unit)?/gi,
		"each time a $1attack targets your unit",
	],
	[/\b(?:[A-Z][A-Za-z'-]*[A-Z] )+(?=models? in your unit)/g, ""],
	[/\b(models?) from your unit\b/gi, "$1 in your unit"],
	[/\bsuch a model\b/gi, "a model in your unit"],
	// Smoke, which also hides the units behind it.
	[
		/\b(?:each time|when) an attack targets either your (?:[A-Z]+ )?unit, or [^,]*, the target has the benefit of cover against that attack/gi,
		"your unit has the Stealth ability",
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
	rows: Row[],
	detachments: Detachment[],
): Stratagem[] {
	const ids = new Set(detachments.map(({ id }) => id));
	const stratagems = rows.flatMap((row): Stratagem | [] => {
		const { id, type, detachment_id: detachment } = row;
		const isCore = !detachment && type === CORE;
		if (!id || !(isCore || (detachment && ids.has(detachment)))) return [];

		const stratagem = readStratagem(row);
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
export function readTargets({ description = "" }: Row): string[] {
	const target = toPlainText(description)
		.match(/TARGET:(.*?)(?:EFFECT:|$)/)?.[1]
		?.replace(/ ?\(excluding [^)]*\)/g, "");
	return [...(target ?? "").matchAll(TARGETS)].flatMap(({ groups }) =>
		splitKeywords(groups?.names ?? ""),
	);
}

/** Reads what a stratagem does in a fight. */
export function readStratagem(
	row: Row,
): Omit<Stratagem, "id" | "detachment" | "keywords"> {
	const name = toRuleName(row.name ?? "");
	const turn = readTurn(row.turn ?? "");
	const phase = row.phase ?? "";
	const cp = Number.parseInt(row.cp_cost ?? "", 10) || 0;
	const text = toPlainText(row.description ?? "");
	const when = text.match(/WHEN:(.*?)TARGET:/)?.[1] ?? "";
	const effect =
		text.match(/EFFECT:(.*?)(?:RESTRICTIONS:|$)/)?.[1]?.trim() ?? "";

	const mortalWounds = readMortalWounds(effect);
	if (mortalWounds) {
		const isCharge = /charge/i.test(phase);
		return {
			name,
			turn,
			attacks: isCharge ? ["melee"] : readAttacks(phase),
			...(isCharge && turn === "own" && { charged: true }),
			versions: [
				{ cp, abilities: [{ name, side: "attack", effects: [mortalWounds] }] },
			],
		};
	}

	const forCharacter = CHARACTER.test(effect);
	return {
		name,
		turn,
		attacks: readAttacks(phase),
		...(forCharacter && { forCharacter }),
		versions: THAT_ROLL.test(effect)
			? [{ cp, abilities: readThatRoll(name, when) }]
			: readVersions(
					name,
					forCharacter
						? effect
								.replace(CHARACTER, "")
								.replace(/\bthat model's\b/gi, "your unit's")
						: effect,
					cp,
				),
	};
}

/** Reads the dice that a stratagem rolls for mortal wounds. */
function readMortalWounds(effect: string): Effect | undefined {
	const dice = MORTAL_WOUNDS.exec(effect)?.groups;
	if (!dice || REMOVED.test(effect)) return undefined;

	const { excluded, names } = ENEMY.exec(effect)?.groups ?? {};
	const target = excluded
		? `NON-${toKeywords(excluded)}`
		: names && toKeywords(names);
	return {
		type: "mortalWounds",
		value: Number(dice.roll),
		dice: dice.models
			? "models"
			: dice.toughness
				? "toughness"
				: readNumber(dice.number),
		...(dice.max && { max: Number(dice.max) }),
		...(dice.backfire && { backfire: Number(dice.backfire) }),
		...(target && { when: { target } }),
	};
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

function readTurn(turn: string): Stratagem["turn"] {
	if (/^your/i.test(turn)) return "own";
	if (/^opponent/i.test(turn)) return "opponent";
	return "either";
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
): StratagemVersion[] {
	const versions = new Map<string, StratagemVersion>();
	for (const { text, extra } of getAlternatives(effect)) {
		for (const found of readAlternative(name, reword(text))) {
			// Abilities that only affect one kind of weapon can't be told apart from the rest.
			const abilities = found.flatMap(
				({ single, leading, optional, ...ability }) =>
					leading || ability.weapon ? [] : ability,
			);
			const key = JSON.stringify(abilities);
			if (abilities.length > 0 && !versions.has(key)) {
				versions.set(key, { cp: cp + extra, abilities });
			}
		}
	}
	return [...versions.values()];
}

/** Splits an effect into the alternatives that the player chooses from, and what each costs extra. */
function getAlternatives(effect: string): { text: string; extra: number }[] {
	const selection = effect.match(SELECTION);
	if (selection) {
		const [sentence = "", ...keywords] = selection;
		const rest = effect.replace(sentence, "");
		return keywords.flatMap((keyword) =>
			getAlternatives(
				rest.replace(/the selected ability/gi, `the ${keyword} ability`),
			),
		);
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
	// Changes to the abilities of a weapon, as in "+1 to the value of that [RAPID FIRE]", aren't known.
	return alternatives.filter(({ text }) => !/to the value of/i.test(text));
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
 * Returns the version that always applies, and stronger versions for conditions that the player has to
 * judge, such as "If your unit is below its Starting Strength, you can re-roll the Hit roll instead".
 */
function readAlternative(name: string, text: string): Ability[][] {
	const choices = readChoices(name, text);
	// The first effect can also depend on such a condition, which the player judges by using it.
	const first = choices[0]?.choice ?? 0;
	const base: Ability[] = [];
	const upgrades = new Map<number, Ability[]>();
	for (const { choice, ability } of choices) {
		if (choice === 0 || choice === first) base.push(ability);
		else upgrades.set(choice, [...(upgrades.get(choice) ?? []), ability]);
	}
	return [
		base,
		...[...upgrades.values()].map((upgrade) => strengthen(base, upgrade)),
	].filter((abilities) => abilities.length > 0);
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
