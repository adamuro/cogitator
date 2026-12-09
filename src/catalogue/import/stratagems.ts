import type { Effect } from "@/simulation/effects";
import { parseKeyword } from "@/simulation/keywords";
import type { AttackType } from "@/simulation/types";
import type {
	Ability,
	Detachment,
	Stratagem,
	StratagemVersion,
} from "../types";
import { readChoices } from "./abilities";
import type { Row } from "./tables";
import { toPlainText, toTitleCase } from "./text";

/** Words that stay in lower case in the middle of a name, as in "Armour of Contempt". */
const MINOR_WORDS =
	/(?<=.)\b(?:a|an|and|as|at|by|for|from|in|into|of|on|or|the|to|with)\b/gi;

/** "Select either the [LETHAL HITS] or [SUSTAINED HITS 1] ability." */
const SELECTION =
	/select (?:either )?(?:the )?(\[[^\]]+\]) or (?:the )?(\[[^\]]+\])(?: abilit(?:y|ies))?\. ?/i;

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

/** Reads the detachments of the regular game, which leaves out those of Boarding Actions. */
export function importDetachments(
	rows: Row[],
	armies: Map<string, string>,
): Detachment[] {
	return rows.flatMap((row) => {
		const army = armies.get(row.faction_id ?? "");
		if (!row.id || !army || row.type) return [];

		return { id: row.id, name: toPlainText(row.name ?? ""), army };
	});
}

/** Reads the stratagems of these detachments that change attacks, and what they do. */
export function importStratagems(
	rows: Row[],
	detachments: Detachment[],
): Stratagem[] {
	const ids = new Set(detachments.map(({ id }) => id));
	return rows.flatMap((row) => {
		const detachment = row.detachment_id ?? "";
		if (!row.id || !ids.has(detachment)) return [];

		const stratagem = readStratagem(row);
		return stratagem.attacks.length > 0 && stratagem.versions.length > 0
			? { id: row.id, detachment, ...stratagem }
			: [];
	});
}

/** Reads what a stratagem does to attacks. */
export function readStratagem(row: Row): Omit<Stratagem, "id" | "detachment"> {
	const name = toTitleCase(toPlainText(row.name ?? "")).replace(
		MINOR_WORDS,
		(word) => word.toLowerCase(),
	);
	const effect = toPlainText(row.description ?? "")
		.match(/EFFECT:(.*?)(?:RESTRICTIONS:|$)/)?.[1]
		?.trim();
	return {
		name,
		turn: readTurn(row.turn ?? ""),
		attacks: readAttacks(row.phase ?? ""),
		versions: effect
			? readVersions(name, effect, Number.parseInt(row.cp_cost ?? "", 10) || 0)
			: [],
	};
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
