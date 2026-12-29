import { isFor } from "@/catalogue/keywords";
import type {
	Ability,
	Detachment,
	Enhancement,
	UnitAbility,
	UnitKeywords,
} from "@/catalogue/types";
import { isForAttack } from "@/simulation/effects";
import type { AttackType } from "@/simulation/types";
import type {
	Battle,
	BattleAbility,
	BattleDetachment,
	BattlePart,
	BattleUnit,
} from "./types";

export const NO_DETACHMENTS: Battle["detachments"] = {
	attacker: [],
	defender: [],
};

/** What has rules that the player can switch on or off, such as a detachment, an enhancement or a rule of the army. */
export interface Switchable {
	abilities: UnitAbility[];
	/** How many alternatives can be used at a time, if that's more than one. */
	limit?: number;
	/** The rules that the player switched on or off, by their index, where that isn't how they start. */
	switched?: Record<number, boolean>;
}

/** A rule that a unit has, because it's for the unit or some of its models. */
export interface UnitRule<Source extends Switchable = BattleDetachment> {
	/** What gives it the rule. */
	source: Source;
	/** Where it is in the abilities of the source. */
	index: number;
	ability: UnitAbility;
	/** Those that have it, or the characters that give it to the unit if it's a rule for leading one. */
	parts: BattlePart[];
	active: boolean;
}

/** Whether a rule works. Those that depend on what happens in the game start switched off. */
export function isActive(
	{ abilities, switched }: Switchable,
	index: number,
): boolean {
	return switched?.[index] ?? !abilities[index]?.optional;
}

/**
 * Switches a rule on or off, which is only remembered where that isn't how it starts. Of alternatives, switching one
 * on switches the others off, or the first of them if it's one too many for a rule that allows several. Switching it
 * off again leaves the one that starts switched on, if there is one.
 */
export function switchRule<Source extends Switchable>(
	source: Source,
	index: number,
	active: boolean,
): Source & Switchable {
	const { switched: _, ...rest } = source;
	const { abilities, limit = 1 } = source;
	const chosen = abilities[index];
	const others = abilities.flatMap((ability, other) =>
		other !== index &&
		isActive(source, other) &&
		areAlternatives(ability, chosen)
			? other
			: [],
	);
	const fitting = others.filter(
		(other) => !doTheSame(abilities[other], chosen),
	);
	const kept = active
		? fitting.slice(Math.max(0, fitting.length - limit + 1))
		: others;

	const changed: Record<number, boolean> = {};
	for (const [other, ability] of abilities.entries()) {
		const starts = !ability.optional;
		const now =
			other === index
				? active
				: areAlternatives(ability, chosen)
					? kept.includes(other) || (!active && starts)
					: isActive(source, other);
		if (now !== starts) changed[other] = now;
	}
	return (
		Object.keys(changed).length > 0 ? { ...rest, switched: changed } : rest
	) as Source & Switchable;
}

/** Whether two alternatives have something in common, such as +1 AP and +1 AP with Lance, which doesn't add up. */
function doTheSame(ability?: UnitAbility, other?: UnitAbility): boolean {
	const effects = new Set(ability?.effects.map((one) => JSON.stringify(one)));
	return Boolean(
		other?.effects.some((effect) => effects.has(JSON.stringify(effect))),
	);
}

/** Switches the rules of a newer version that the player had switched, with only one alternative of each on. */
export function keepSwitched<Source extends Switchable>(
	fresh: Source,
	{ switched = {} }: Switchable,
): Source & Switchable {
	return Object.entries(switched).reduce<Source & Switchable>(
		(source, [index, active]) => switchRule(source, Number(index), active),
		fresh,
	);
}

/**
 * Returns detachments that a side is organised in instead, such as those of a list, with the rules switched as the
 * player switched them where the side had the same detachments before.
 */
export function keepSwitchedOf(
	detachments: Detachment[],
	before: BattleDetachment[],
): BattleDetachment[] {
	return detachments.map((detachment) => {
		const old = before.find(({ id }) => id === detachment.id);
		return old ? keepSwitched(detachment, old) : detachment;
	});
}

/**
 * Whether only one of two abilities of the same source can be used at a time. A unit only plays one side of a fight, so
 * what they do for the other side is a choice of its own.
 */
export function areAlternatives(
	ability: UnitAbility,
	other: UnitAbility | undefined,
): boolean {
	return (
		ability.alternative === true &&
		other?.alternative === true &&
		ability.side === other.side &&
		ability.name === other.name
	);
}

/** The army that a unit is in: the one of its detachments, which can take it as an ally, or where it was chosen from. */
export function getArmy(
	{ army }: BattleUnit,
	detachments: BattleDetachment[],
): string | undefined {
	return detachments[0]?.army ?? army;
}

/** Whether an army takes a unit of other armies as an ally, which doesn't have the rules that ask for its own army. */
export function isAlly(
	{ armies }: Pick<BattlePart, "armies">,
	army: string | undefined,
): boolean {
	return army !== undefined && armies !== undefined && !armies.includes(army);
}

/** Adds a detachment to those of the army, or takes it away. Those of other armies make way for it. */
export function toggleDetachment(
	chosen: BattleDetachment[],
	detachment: Detachment,
): BattleDetachment[] {
	const { id, army } = detachment;
	return chosen.some((other) => other.id === id)
		? chosen.filter((other) => other.id !== id)
		: [...chosen.filter((other) => other.army === army), detachment];
}

/** The rules of the detachments that a unit has, in the order of the detachments. */
export function getUnitRules(
	unit: BattleUnit,
	detachments: BattleDetachment[],
): UnitRule[] {
	if (detachments.length === 0) return [];

	const keywords = getPartKeywords(unit, detachments);
	return detachments.flatMap((source) =>
		source.abilities.flatMap((ability, index) => {
			const parts = getHolders(unit, ability, keywords);
			return parts.length > 0
				? { source, index, ability, parts, active: isActive(source, index) }
				: [];
		}),
	);
}

/**
 * The parts of a unit that a rule is for: all of them if it's for units with the unit's keywords, or those whose
 * models have the keywords if it's for models. Only the characters that lead the unit can give it a rule for
 * leading one. What an enhancement does to its bearer, or to the unit that the bearer leads, is the bearer's.
 */
export function getHolders(
	unit: BattleUnit,
	ability: UnitKeywords & Pick<Ability, "single" | "leading">,
	keywords: ReadonlyMap<string, string[]>,
	bearer?: BattlePart,
): BattlePart[] {
	const { parts } = unit;
	let holders = parts;
	if (ability.keywords || ability.excluded) {
		const own = ({ id }: BattlePart) => keywords.get(id) ?? [];
		const isWhole = !ability.models;
		holders = isWhole
			? isFor(ability, parts.flatMap(own))
				? parts
				: []
			: parts.filter((part) => isFor(ability, own(part)));
	} else if (bearer && (ability.single || ability.leading)) {
		holders = [bearer];
	}
	return ability.leading
		? holders.filter((part) => part !== parts[0])
		: holders;
}

/** The rules that change this side of a fight for this type of attack, which the player can switch. */
export function getRuleSwitches(
	unit: BattleUnit,
	detachments: BattleDetachment[],
	side: Ability["side"],
	type?: AttackType,
): UnitRule[] {
	return getUnitRules(unit, detachments).filter((rule) =>
		isSwitchable(rule, side, type),
	);
}

/** Puts the alternatives of a rule together, of which only one can be used at a time. The others are on their own. */
export function groupAlternatives<Source extends Switchable>(
	rules: UnitRule<Source>[],
): UnitRule<Source>[][] {
	const groups: UnitRule<Source>[][] = [];
	for (const rule of rules) {
		const group = groups.find(
			([first]) =>
				first?.source === rule.source &&
				areAlternatives(first.ability, rule.ability),
		);
		if (group) group.push(rule);
		else groups.push([rule]);
	}
	return groups;
}

/** Whether a rule changes this side of a fight for this type of attack, or for any without one. */
export function isSwitchable(
	{ ability }: Pick<UnitRule, "ability">,
	side: Ability["side"],
	type?: AttackType,
): boolean {
	return (
		ability.side === side &&
		ability.effects.some((effect) => isForAttack(effect, type))
	);
}

/**
 * Adds what the detachments of the army do for a unit: the keywords that they give its models, and their rules that
 * work, as abilities. A rule for models that only some parts have the keywords for is theirs alone, like an ability
 * of a single model, so it only changes their attacks, or the attacks against their models.
 */
export function addDetachments(
	unit: BattleUnit,
	detachments: BattleDetachment[],
): BattleUnit {
	if (detachments.length === 0) return unit;

	const abilities = getUnitRules(unit, detachments).flatMap((rule) =>
		toAbilities(unit, rule, rule.source.id),
	);
	const keywords = getPartKeywords(unit, detachments);
	const parts = unit.parts.map((part) => ({
		...part,
		keywords: keywords.get(part.id) ?? part.keywords,
	}));
	return { ...unit, parts, abilities: [...unit.abilities, ...abilities] };
}

/** The abilities that a rule that works gives to a unit, or to each of the parts that have it. */
export function toAbilities(
	unit: BattleUnit,
	{ index, ability, parts, active }: Omit<UnitRule<Switchable>, "source">,
	source: string,
): BattleAbility[] {
	if (!active) return [];

	const { keywords, excluded, models, alternative, ...rest } = ability;
	const id = `${source}-${index}`;
	const [first] = parts;
	// A leader gives it to the whole unit, unless it's about the leader alone.
	const isWhole = ability.leading || parts.length === unit.parts.length;
	if (first && isWhole && !ability.single) {
		return [{ ...rest, id, partId: first.id, active }];
	}
	return parts.map((part) => ({
		...rest,
		id: `${id}-${part.id}`,
		partId: part.id,
		single: true,
		active,
	}));
}

/** Keeps the detachments that the unit's army can still use, with their latest rules. */
export function refreshDetachments(
	used: BattleDetachment[],
	usable: Detachment[],
): BattleDetachment[] {
	const fresh = used.flatMap((old) => {
		const detachment = usable.find(({ id }) => id === old.id);
		if (!detachment) return [];

		const refreshed = keepSwitched(detachment, old);
		return JSON.stringify(refreshed) === JSON.stringify(old) ? old : refreshed;
	});
	return fresh.length === used.length &&
		fresh.every((detachment, index) => detachment === used[index])
		? used
		: fresh;
}

/**
 * The keywords of the models of each part of a unit, by the id of the part, with those that detachments give them.
 * The name of a datasheet is one of its keywords too. Those given to units with some keywords are given to all of a
 * unit's models, since the unit has their keywords.
 * @param enhancement The one that the unit has, or could have, with the keywords that the player selects for it.
 */
export function getPartKeywords(
	unit: BattleUnit,
	detachments: BattleDetachment[],
	enhancement: Enhancement | undefined = unit.enhancement,
): Map<string, string[]> {
	const grants = detachments
		.flatMap((detachment) => detachment.grants ?? [])
		.filter(
			({ keyword, selected }) => !selected || isNeeded(keyword, enhancement),
		);
	const own = ({ keywords, name }: BattlePart) => [
		...keywords,
		name.toUpperCase(),
	];
	const all = unit.parts.flatMap(own);
	return new Map(
		unit.parts.map((part) => {
			const granted = grants
				// Units are selected for the army, before characters are attached to them.
				.filter(({ models, selected, ...units }) =>
					isFor(units, models || selected ? own(part) : all),
				)
				.map(({ keyword }) => keyword);
			return [part.id, [...new Set([...own(part), ...granted])]];
		}),
	);
}

/**
 * Whether a unit needs a keyword to have an enhancement, which is for characters unless it's an upgrade. A player who
 * gives it to a unit that can be selected for the keyword has selected it.
 */
function isNeeded(keyword: string, enhancement?: Enhancement): boolean {
	if (!enhancement) return false;
	const { keywords = [], upgrade } = enhancement;
	return keyword === "CHARACTER"
		? !upgrade
		: keywords.some((name) => ` ${name} `.includes(` ${keyword} `));
}
