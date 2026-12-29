import { isSimulated, parseKeyword } from "@/simulation/keywords";
import type { AttackType } from "@/simulation/types";
import type {
	Ability,
	Detachment,
	Stratagem,
	UncountedDetachmentRule,
	UncountedRule,
} from "../types";
import { readBearer, splitByUnits, toThisUnit } from "./detachments";
import { readOnlyPhase } from "./phrases";
import { AFTER_SHOOTING, rewordForOwnUnit } from "./rewording";
import { splitStratagem } from "./stratagems";
import type { Row, Tables } from "./tables";
import { toPlainText, toRuleName } from "./text";

/** What a rule is about, apart from its name. */
type About = Omit<UncountedRule, "name">;

/** What can stand between the first of several characteristics and that word, such as " and Save". */
const MORE_CHARACTERISTICS =
	"(?:,? (?:(?:and|or) )?(?:ap|armour penetration|attacks|ballistic skill|bs|damage|leadership|move|objective control|range|save|strength|t|toughness|weapon skill|wounds|ws))*";
/** Characteristics that a rule changes, as in "the Toughness and Save characteristics", rather than those that it needs. */
const characteristics = (names: string) =>
	`(?<!\\b(?:with an?|up to its) )\\b(?:${names})${MORE_CHARACTERISTICS} characteristics?\\b`;

/** What makes a unit harder to hurt. */
const DEFENCE = new RegExp(
	[
		"\\bfeel no pain\\b",
		"\\binvulnerable sav(?:e|ing)\\b",
		"\\binsv\\b",
		"\\bstealth\\b(?! (?:battlesuits?|drones?|projectors?)\\b)",
		"\\bsav(?:e|ing) (?:roll|throw)s?\\b",
		"(?<!\\bcannot have )\\bthe benefit of cover\\b",
		characteristics("save|t|toughness|wounds"),
		"[+-]\\d (?:sv|t|w)\\b",
		"\\b\\d\\+ sv\\b",
	].join("|"),
	"i",
);
/** What changes attacks, whoever makes them. */
const ATTACKS = new RegExp(
	[
		"\\b(?:hit|wound|damage) rolls?\\b",
		"\\bcritical (?:hit|wound)s?\\b",
		"\\b(?:armour penetration|ballistic skill|weapon skill)\\b",
		characteristics("ap|attacks|bs|damage|strength|ws"),
		"[+-]\\d (?:a|ap|bs|d|s|ws)\\b",
		"\\bto the target's t\\b",
		"\\bto determine (?:the a|the number of attacks|how many attacks)\\b",
		"\\bcannot have the benefit of cover\\b",
		"\\bcan (?:shoot|fight) (?:again|one additional time)\\b",
		// Weapon abilities, but for those that only say when or how often a weapon can be used, and "[TORRENT] attacks".
		"\\[(?!assault|close-quarters|extra attacks|one shot|pistol|psychic)[a-z][^\\]]*\\](?! (?:(?:melee|ranged) )?(?:attack|weapon)s?\\b)",
	].join("|"),
	"i",
);
const MORTAL_WOUNDS = /\bsuffers? [^.;]*\bmortal wounds?\b/i;

/** Attacks that a rule changes because of the unit that they're made against, which is the one that has the rule. */
const AGAINST_UNIT =
	/\battacks?\b[^.,;]*? (?:targets?|targeting|allocated to|made against) (?:a model in |models in )?(?:this (?:unit|model)|the bearer|your unit)\b(?!'s (?!unit\b))|\bsaving throw [^.]*\bis failed\b|\benemy (?:model|unit)(?:'s|s') (?:melee |ranged )?attacks have\b/i;
/** The unit's own attacks, after a sentence about those against it. */
const BY_UNIT =
	/\bth(?:is|e) (?:unit|model|bearer)(?:'s [a-z ]*(?:attacks|weapons)| makes)\b/i;
/** "The Save characteristic of models in that enemy unit", which only the attacks against it care about. */
const OF_ENEMY = /\b(?:of|in) (?:models in )?that enemy (?:unit|model)\b/i;
const ENEMY = /\benemy\b|\battacking unit\b|\btarget of that attack\b/i;
/** What the unit does to those that attack it, or that have destroyed some of its models. */
const REACTION =
	/\benemy (?:unit|model) targets this\b|\battacking unit\b|\bwas destroyed by those attacks\b/i;

/** Other units, which a rule is for from then on, unless it only needs them to be near. */
const OTHERS = new RegExp(
	[
		'(?<!\\bwithin \\d+" of (?:an? |one or more )?)\\b[Ff]riendly\\b',
		"\\bfrom your army\\b(?! with this ability\\b)",
		"\\b[Dd]isembark",
		"\\b(?:this unit|the bearer) is embarked within\\b",
		"\\baffected by this ability\\b",
		"\\bGuided unit\\b",
		"\\bFORTIFICATION units\\b",
		"(?<!\\bin the same unit as this model\\b.*)\\bthose \\p{Lu}{2}[\\p{Lu} '-]* (?:units|models)\\b",
		"\\b(?:because|as a result) of (?:a model in )?this\\b",
	].join("|"),
	"u",
);
/** The unit itself, in a rule that has named others. */
const OWN =
	/\bth(?:is|e) (?:unit|model|bearer)(?:'s (?:melee |ranged )?(?:attacks|weapons)| has| makes an?)\b/i;

/** An enemy unit that attacks, in what a stratagem is used after, which makes all of it about those attacks. */
const ATTACKED =
	/\benemy unit (?:targets|has (?:just )?selected i?ts targets)\b/i;
/** The unit that a stratagem is used for, with its keywords or without. */
const YOUR_UNIT =
	/\b(?:your(?: selected)?(?: \p{Lu}{2}[\p{Lu}'-]*)*|that(?: \p{Lu}{2}[\p{Lu}'-]*)+) (?:unit|model)(?:s(?!'))?(?<possessive>'s|s')?/gu;

/** What a unit does for the one that its character leads, which the rule goes on to call "that unit". */
const LEADING =
	/\bwhile (?:this (?:model|unit)|the bearer) is leading an? (?:[a-z' -]+ )?unit\b/i;
/** Explanations at the end of a rule. */
const NOTES = / ?\b(?:Designer's Note|Example): .*$/i;
/** What the unit pays for using a rule, which it isn't for. */
const PRICE =
	/\b(?:(?:this|your|that PSYKER|this PSYKER)(?: ?'s)?(?: (?:unit|model))?(?:'s unit)?|the bearer(?:'s unit)?) suffers [^.,;:]*?mortal wounds?/gi;
/** What happens to the units nearby once a model is destroyed isn't part of the attacks. */
const LAST_BREATH = /\bdeadly demise\b/i;
/** Where the parts of a rule start, but not within the brackets of "[LETHAL HITS: non-VEHICLE]". */
const PART = /(?<=[.:;]) +(?![^[]*\])/;

/** What's known about a rule apart from what it does. */
interface Context {
	/** The keywords of the unit that has it, which can be one of the friendly units that it's for. */
	keywords?: string[];
	/** When a stratagem is used, such as "Your Shooting phase, when a friendly unit is selected to shoot". */
	when?: string;
}

/**
 * Finds out whose attacks a rule is about, if it's about a fight at all. It's for rules that the import doesn't
 * understand, so that players know what isn't counted. It only looks for the words that rules about a fight use, so it
 * says far less than reading a rule does, but recognises nearly every one.
 */
export function findSides(
	description: string,
	{ keywords = [], when = "" }: Context = {},
): About[] {
	const own = rewordForOwnUnit(description.replace(NOTES, ""), keywords);
	const text = (
		LEADING.test(own) ? own.replace(/\bthat unit\b/g, "this unit") : own
	).replace(PRICE, "");
	const attack = readAttackType(`${when} ${text}`);
	const isAttacked = ATTACKED.test(when);

	const found = new Map<Ability["side"], About>();
	const add = (side: Ability["side"], forOthers: boolean) => {
		// The mortal wounds of a bomb that's dropped in the opponent's Fight phase go with any attack.
		const isAnyAttack =
			side === "attack" && /\bopponent's fight phase\b/i.test(text);
		const isForOthers = forOthers && found.get(side)?.forOthers !== false;
		found.set(side, {
			side,
			...(attack && !isAnyAttack && { attack }),
			forOthers: isForOthers,
		});
	};

	let before = "";
	let isAgainstUnit = false;
	for (const part of text.split(PART)) {
		before += ` ${part}`;
		if (LAST_BREATH.test(part)) continue;

		isAgainstUnit =
			isAttacked ||
			AGAINST_UNIT.test(part) ||
			(isAgainstUnit && !BY_UNIT.test(part));
		const forOthers = OTHERS.test(before) && !OWN.test(part);
		if (DEFENCE.test(part)) {
			add(OF_ENEMY.test(part) ? "attack" : "defence", forOthers);
		}
		if (ATTACKS.test(part)) {
			// What the unit does once it has shot only helps those that attack after it.
			const isAfterwards = AFTER_SHOOTING.test(`${when} ${before}`);
			if (isAgainstUnit) add("defence", forOthers);
			else add("attack", forOthers || isAfterwards);
		}
		if (MORTAL_WOUNDS.test(part) && ENEMY.test(before)) {
			const isReaction = isAttacked || REACTION.test(before);
			add(isReaction ? "defence" : "attack", forOthers);
		}
	}
	return [...found.values()].map(({ forOthers, ...about }) => ({
		...about,
		...(forOthers && { forOthers }),
	}));
}

/** The type of the attacks that a rule names, or of the phase that it's used in, if there's only one. */
function readAttackType(text: string): AttackType | undefined {
	const isNamed = (type: AttackType) =>
		new RegExp(`\\b${type} (?:attacks?|weapons?)\\b`, "i").test(text);
	const isRanged = isNamed("ranged");
	const isMelee = isNamed("melee");
	if (isRanged && isMelee) return undefined;
	if (isRanged || isMelee) return isRanged ? "ranged" : "melee";
	return readOnlyPhase(text);
}

/** What a transport's passengers do with their weapons, which the app knows nothing of. It's a core ability. */
const FIRING_DECK = "Firing Deck";
/** A tag at the end of a name, such as "(Aura)" or "(Psychic)". */
const TAG = / ?\(.*\)$/;

/**
 * Names the rules of a datasheet that can change a fight, but that the import hasn't read.
 * @param names Those of the abilities that datasheets share, by their ids.
 * @param read The names of the abilities and the wargear that it has read.
 */
export function findUncountedAbilities(
	rows: Row<"Datasheets_abilities">[],
	names: Map<string, string>,
	read: string[],
	keywords: string[],
): UncountedRule[] {
	const counted = new Set(read.map((name) => name.toLowerCase()));
	const uncounted = rows.flatMap((row): UncountedRule[] => {
		const name = toPlainText(names.get(row.ability_id ?? "") ?? row.name ?? "");
		if (name === FIRING_DECK) {
			const number = toPlainText(row.parameter ?? "");
			return [
				{ name: `${name} ${number}`.trim(), side: "attack", attack: "ranged" },
			];
		}
		// The rules of armies are read apart from this, and the simulation knows most of the abilities of weapons.
		if (["Core", "Faction"].includes(row.type ?? "")) return [];
		if (isSimulated(parseKeyword(name))) return [];

		const title = toRuleName(name.replace(TAG, ""));
		return counted.has(title.toLowerCase())
			? []
			: findSides(toPlainText(row.description ?? ""), { keywords }).map(
					(about) => ({ name: title, ...about }),
				);
	});
	return withoutCopies(uncounted);
}

/**
 * Names the rules, enhancements and stratagems of a detachment that can change a fight, but that aren't among those
 * that the import has read, with the units that they're for.
 * @param stratagems Those that it has read, of every detachment.
 */
export function findUncountedRules(
	{ id, abilities, enhancements }: Detachment,
	stratagems: Stratagem[],
	tables: Pick<Tables, "Detachment_abilities" | "Enhancements" | "Stratagems">,
): UncountedDetachmentRule[] {
	const isOwn = (row: { detachment_id?: string }) => row.detachment_id === id;
	const isRead = (row: { id?: string }) =>
		[...enhancements, ...stratagems].some((other) => other.id === row.id);
	return withoutCopies([
		...tables.Detachment_abilities.filter(isOwn).flatMap((row) => {
			const name = toPlainText(row.name ?? "");
			if (abilities.some((ability) => ability.name === name)) return [];
			const text = toPlainText(row.description ?? "").replace(NOTES, "");
			return splitByUnits(text).flatMap(({ units, text }) =>
				findSides(toThisUnit(text)).map((about) => ({
					name,
					...about,
					...units,
				})),
			);
		}),
		...tables.Enhancements.filter(isOwn).flatMap((row) => {
			if (isRead(row)) return [];
			const text = toPlainText(row.description ?? "");
			const [first = "", ...rest] = text.split(/(?<=\.) +/);
			const units = readBearer(first);
			// Upgrades are for other units too.
			const isForCharacters = units?.models && row.upgrade !== "true";
			return findSides(rest.join(" "), units).map((about) => ({
				name: toPlainText(row.name ?? "").replace(TAG, ""),
				...about,
				...units,
				...(isForCharacters && { enhancement: true }),
			}));
		}),
		...tables.Stratagems.filter(isOwn).flatMap((row) => {
			if (isRead(row)) return [];
			const { when, effect } = splitStratagem(row);
			const text = effect.replace(YOUR_UNIT, (_, possessive?: string) =>
				possessive ? "this unit's" : "this unit",
			);
			return findSides(text, { when }).map((about) => ({
				name: toRuleName(row.name ?? ""),
				...about,
				stratagem: row.id,
			}));
		}),
	]);
}

/** Some datasheets have the same rule for several of their models. */
function withoutCopies<Rule>(rules: Rule[]): Rule[] {
	const texts = rules.map((rule) => JSON.stringify(rule));
	return rules.filter(
		(_, index) => texts.indexOf(texts[index] ?? "") === index,
	);
}
