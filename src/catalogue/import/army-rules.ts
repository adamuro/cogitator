import type { Effect } from "@/simulation/effects";
import type { AttackType } from "@/simulation/types";
import type { Ability, ArmyRule, Unit, UnitAbility } from "../types";
import { readArmyRule } from "./detachments";
import { readPhase } from "./phrases";
import type { Row } from "./tables";
import { toPlainText, toRuleName, toRulesText } from "./text";

const SIDES: Ability["side"][] = ["attack", "defence"];

/** A part of a rule under a heading of its own, such as an order. The first one has no heading. */
interface Section {
	title: string;
	text: string;
}

/**
 * A line of words that start with a capital letter, without a full stop, such as "TAKE AIM!" or "2. DOOM". Dice that
 * a part of the rule needs, such as "Double 4+", aren't headings.
 */
const HEADING =
	/^(?!.*(?:\d[.+]?|[.:;])$)(?:\d\. )?\(?\p{Lu}\S*(?: (?:\(?\p{Lu}\S*|of|the|and|for))*$/u;

/**
 * "Select one of the Orders below", or "have one of two abilities: …", which makes the parts that follow alternatives.
 * One of the "other" abilities can be chosen besides those that the units have already.
 */
const ONE_OF =
	/\b(?:select|have) one of (?:the (?!other\b)[^.:;]*\bbelow\b|two abilities:)/i;
/** "Use those dice to activate up to two Blessings of Khorne (see below)", which are alternatives too. */
const UP_TO = /\bactivate up to (?<limit>two|three) [^.]*\bbelow\b/i;
const LIMITS: Record<string, number> = { two: 2, three: 3 };

/** "If your Army Faction is HERETIC ASTARTES, …", so allies in another army don't have the rule. */
const OWN_ARMY = /\bif your Army Faction is\b/i;
/** A rule is for the units that have it, as in "friendly ORKS units with this ability", whatever their keywords. */
const HAVING_IT = / with (?:this|the [^.,;]{1,40}) ability\b/gi;
/** "WHEN: … TARGET: … EFFECT: …", as rules that are used like stratagems are written. */
const USE =
	/^WHEN: (?<when>.*?) TARGET: .*? EFFECT: (?<effect>.*?)(?: RESTRICTIONS: .*)?$/;
/** An aura of a unit, which other units get. */
const AURA = /^[^.:]*\(Aura\): /;
/** What always works, rather than depending on what happens in the game or what the player chooses. */
const SOMETIMES = /\b(?:if|while|when|each time|select|until)\b/i;

/** "While an enemy unit is within Contagion Range …, it is Afflicted", so the rule is about what that does to it. */
const STATE =
	/\bwhile an enemy unit is within [^.]*?, it is (?<state>\p{Lu}\p{Ll}+)\b/u;
/** What an enemy unit's own attacks suffer is the same as if the units that they target were in cover. */
const COVER_FROM_ENEMY =
	/Each time a model in this unit makes a ranged attack, enemy units have the benefit of cover against that attack\. ?/;
/** What changes the characteristics of an enemy model changes the attacks that target it. */
const OF_TARGET: Partial<
	Record<Effect["type"], "targetToughness" | "targetSave">
> = { toughness: "targetToughness", save: "targetSave" };

/** A part that only does more for some units: "if this unit has the BATTLELINE keyword and/or it is within 6" of …". */
const IF_KEYWORD = /\bif this unit has the (?<keyword>[\p{Lu} ]+) keyword\b/u;
/** "Each time an attack targets this unit, if … and this unit is not a VEHICLE, subtract 1 from the Wound roll." */
const UNLESS_KEYWORD =
	/\battack targets this unit\b[^.]*\bthis unit is not an? (?<keyword>\p{Lu}{2,})\b/u;
/** A part of a sentence that only works together with the rest of it: "improve … and, if …, that attack has …". */
const AND_IF = /\band, if\b/;
/** "Each OFFICER's datasheet will specify … which units are eligible to receive those Orders." */
const RECIPIENTS =
	/\bdatasheet will specify\b[^.]*\bwhich units are eligible to receive those (?<name>\p{Lu}\p{Ll}+)/u;
/** The units in "can issue up to 2 Orders to Regiment or GAUNT'S GHOSTS units". */
const RECIPIENT =
	/(?<names>\p{Lu}[\p{L}'-]*(?: (?:or )?\p{Lu}[\p{L}'-]*)*) units?\b/gu;

/**
 * Units that can have two orders: "that unit can be affected by up to two different Orders at the same time", or "select
 * one Order to affect this unit …, in addition to any other Orders".
 */
const TWO_AT_ONCE =
	/\bby up to two different (?<name>\p{Lu}\p{Ll}+) at the same time\b|\bin addition to any other (?<other>\p{Lu}\p{Ll}+) issued to this unit\b/u;

/** What the text of an army's rule says about it. */
interface ReadRule {
	rule: Omit<ArmyRule, "id">;
	/** Whether it also helps units of the army that don't have it themselves. */
	isShared: boolean;
	/** What it calls its parts if units can only receive them from others, such as "Orders". */
	received?: string;
}

/** The rule of an army with the units that have it. */
export interface ImportedRule extends ReadRule {
	rule: ArmyRule;
	/** The ids of the datasheets that have it themselves. */
	holders: Set<string>;
}

/**
 * Reads the rules of every army that change a fight.
 *
 * @param rows The abilities that datasheets share, which include the rules of armies.
 * @param links The abilities of each datasheet.
 * @param detachmentRules The rules of detachments, some of which let more units receive orders.
 */
export function importArmyRules(
	rows: Row<"Abilities">[],
	links: Row<"Datasheets_abilities">[],
	detachmentRules: Row<"Detachment_abilities">[] = [],
): ImportedRule[] {
	const holders = new Map<string, Set<string>>();
	for (const { type, ability_id = "", datasheet_id = "" } of links) {
		if (type !== "Faction") continue;
		const ids = holders.get(ability_id) ?? new Set();
		holders.set(ability_id, ids.add(datasheet_id));
	}
	const sentences = detachmentRules.flatMap(({ description = "" }) =>
		toPlainText(description).split(/(?<=\.) /),
	);

	return [...holders].flatMap(([id, ids]) => {
		const row = rows.find((other) => other.id === id);
		const { rule, ...read } = readRule(
			row?.name ?? "",
			row?.description ?? "",
			(name) => [
				...links
					.filter(
						(link) =>
							ids.has(link.datasheet_id ?? "") &&
							toPlainText(link.name ?? "").toLowerCase() === name.toLowerCase(),
					)
					.map(({ description = "" }) => toPlainText(description)),
				...sentences,
			],
		);
		return rule.abilities.length > 0
			? { ...read, rule: { id, ...rule }, holders: ids }
			: [];
	});
}

/**
 * Gives the units of each army its rules. Allies only have some of them in another army, which the app looks after
 * once it's known which army a unit is in.
 *
 * @param links The abilities of each datasheet.
 */
export function addArmyRules(
	units: Unit[],
	rules: ImportedRule[],
	links: Row<"Datasheets_abilities">[],
): Unit[] {
	const given = new Map<string, ArmyRule[]>();
	for (const { rule, holders, isShared, received } of rules) {
		const having = units.filter(({ id }) => holders.has(id));
		const armies = new Set(having.map(({ faction }) => faction));
		const isDoubled = ({ id }: Unit) =>
			received !== undefined &&
			links.some(({ datasheet_id, description = "" }) => {
				if (datasheet_id !== id) return false;
				const { name, other = name } =
					TWO_AT_ONCE.exec(toPlainText(description))?.groups ?? {};
				return other === received;
			});
		for (const unit of isShared
			? units.filter(({ faction }) => armies.has(faction))
			: having) {
			given.set(unit.id, [
				...(given.get(unit.id) ?? []),
				isDoubled(unit) ? { ...rule, limit: 2 } : rule,
			]);
		}
	}
	return units.map((unit) => {
		const armyRules = given.get(unit.id);
		return armyRules ? { ...unit, armyRules } : unit;
	});
}

/**
 * Reads the rule of an army, whose parts can be alternatives, such as orders.
 *
 * @param getTexts Finds an ability by its name on the datasheets that have the rule, such as "Orders", and what else
 * could say more about it.
 */
export function readRule(
	title: string,
	description: string,
	getTexts: (name: string) => string[] = () => [],
): ReadRule {
	const name = toRuleName(title.replace(/ \(.*\)$/, ""));
	const sections = splitSections(description);
	const intro = sections[0]?.text ?? "";
	const phase = readPhase(intro);
	const state = STATE.exec(intro)?.groups?.state;
	const received = RECIPIENTS.exec(intro)?.groups?.name;
	const recipients = received
		? readRecipients(received, getTexts(received))
		: [];

	let isOneOf = false;
	let limit = 1;
	/** What the state of an enemy unit does, whichever alternative is chosen. */
	let common: UnitAbility[] = [];
	const found: UnitAbility[] = [];
	for (const section of sections) {
		const isChoice = isOneOf;
		const abilities = state
			? readEnemySection(name, section.text, state)
			: readSection(
					isChoice || !section.title ? name : section.title,
					section.text,
					phase,
				);
		if (state && !isChoice) common = [...common, ...abilities];
		else {
			const isCombined = isChoice || AND_IF.test(section.text);
			const combined = isCombined
				? combine([...common, ...abilities], section.text)
				: abilities;
			found.push(
				...combined.map((ability) => ({
					...ability,
					...(isChoice && { optional: true, alternative: true }),
				})),
			);
		}

		const upTo = UP_TO.exec(section.text)?.groups?.limit;
		if (upTo) limit = LIMITS[upTo.toLowerCase()] ?? 1;
		isOneOf ||= upTo !== undefined || ONE_OF.test(section.text);
	}

	// Alternatives can do the same thing, as far as a fight goes.
	const seen = new Set<string>();
	const abilities = found
		.map((ability) =>
			recipients.length > 0 ? { ...ability, keywords: recipients } : ability,
		)
		.filter((ability) => {
			const key = JSON.stringify(ability);
			return !seen.has(key) && seen.add(key);
		});
	return {
		rule: {
			name,
			abilities,
			...(limit > 1 && { limit }),
			...(!OWN_ARMY.test(intro) && { forAllies: true }),
		},
		isShared:
			state !== undefined || abilities.every(({ keywords }) => keywords),
		...(received && { received }),
	};
}

function splitSections(description: string): Section[] {
	const sections: { title: string; lines: string[] }[] = [
		{ title: "", lines: [] },
	];
	for (const line of toRulesText(description).split("\n")) {
		const last = sections.at(-1);
		if (!HEADING.test(line)) {
			if (!AURA.test(line)) last?.lines.push(line);
		} else if (!last?.title || last.lines.length > 0) {
			// A heading right under another one is a subtitle, such as "KA'TAH ABILITY".
			const title = line.replace(/^\d\. | \(.*\)$/g, "");
			sections.push({ title: toRuleName(title), lines: [] });
		}
	}
	return sections.map(({ title, lines }) => ({
		title,
		// Weapon abilities in a list are a choice between them.
		text: lines
			.join("\n")
			.replace(/(?<=\])\n• (?=\[)/g, " or ")
			.replace(/\n(?:• )?|^• /g, " ")
			.trim(),
	}));
}

/**
 * Reads what a part of a rule does for the units that have it, or for those that it names by their keywords.
 * @param phase The attacks of the phase that the whole rule is used in, if it's only used in one.
 */
function readSection(
	name: string,
	text: string,
	phase?: AttackType,
): UnitAbility[] {
	const { when, effect = text } = USE.exec(text)?.groups ?? {};
	const attack = when
		? readPhase(when)
		: /\buntil the end of the phase\b/i.test(text)
			? phase
			: undefined;
	const unless = UNLESS_KEYWORD.exec(text)?.groups?.keyword;
	const isForHolders = when !== undefined || text.search(HAVING_IT) !== -1;

	return readArmyRule(
		name,
		effect
			.replace(HAVING_IT, "")
			// "A model from your army in a Guided unit" is in a unit that has the rule.
			.replace(
				/\ba model from your army in an? \p{Lu}\p{Ll}+ unit\b/gu,
				"a model in this unit",
			),
	).map(({ keywords, excluded, models, ...ability }) => ({
		...ability,
		...(SOMETIMES.test(text) && { optional: true }),
		...(!isForHolders && {
			...(keywords && { keywords }),
			...(excluded && { excluded }),
			...(models && { models }),
		}),
		...(unless && ability.side === "defence" && { excluded: [unless] }),
		effects: attack
			? ability.effects.map((other) => ({
					...other,
					when: { attack, ...other.when },
				}))
			: ability.effects,
	}));
}

/**
 * Reads what a part of a rule does to an enemy unit in some state, which says "this unit" or "that unit" for it. It's
 * turned around, into what that does for the army's own units: worse attacks of the enemy make it harder to hurt
 * them, and worse characteristics make it easier for them to hurt the enemy.
 */
function readEnemySection(
	name: string,
	text: string,
	state: string,
): UnitAbility[] {
	const [, always] = text.split(`while an enemy unit is ${state}, `);
	const own = (always ?? text)
		.replace(COVER_FROM_ENEMY, "")
		.replace(/\bthat unit\b/g, "this unit");
	const abilities = readArmyRule(name, own);
	const getEffects = (side: Ability["side"]) =>
		abilities
			.filter((ability) => ability.side === side)
			.flatMap(({ effects }) => effects);

	const cover: Effect = { type: "cover", when: { attack: "ranged" } };
	const turned: Record<Ability["side"], Effect[]> = {
		attack: getEffects("defence").flatMap((effect): Effect | [] => {
			const type = OF_TARGET[effect.type];
			return type && "value" in effect && typeof effect.value === "number"
				? { type, value: effect.value }
				: [];
		}),
		defence: [
			...(COVER_FROM_ENEMY.test(text) ? [cover] : []),
			...getEffects("attack"),
		],
	};
	return SIDES.flatMap((side) =>
		turned[side].length > 0
			? { name, side, effects: turned[side], optional: true }
			: [],
	);
}

/**
 * Puts together what works at the same time, for each side of a fight: the first ability on its own, and with what else
 * the rule does under other circumstances. Units that always meet those only have them together.
 */
function combine(abilities: UnitAbility[], text: string): UnitAbility[] {
	const keyword = IF_KEYWORD.exec(text)?.groups?.keyword;
	return SIDES.flatMap((side) => {
		const [first, ...others] = abilities.filter(
			(ability) => ability.side === side,
		);
		if (!first || others.length === 0) return first ?? [];

		return [
			{ ...first, ...(keyword && { excluded: [keyword] }) },
			...others.map((other) => ({
				...first,
				effects: [...first.effects, ...other.effects],
			})),
		].map((ability) => ({ ...ability, optional: true, alternative: true }));
	});
}

/**
 * The keywords of the units that the rule can be used on, if the datasheets of those who use it name them, as in "This
 * OFFICER can issue up to 2 Orders to Regiment units".
 */
function readRecipients(name: string, texts: string[]): string[] {
	const names = texts.flatMap((text) =>
		text
			.split(new RegExp(`\\b${name.replace(/s$/, "")}s? to:? (?:an? )?`))
			.slice(1)
			.flatMap((rest) => [...rest.matchAll(RECIPIENT)])
			.flatMap(({ groups }) => groups?.names?.split(" or ") ?? []),
	);
	return [...new Set(names.map((keyword) => keyword.toUpperCase()))].sort();
}
