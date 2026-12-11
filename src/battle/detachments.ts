import type {
	Ability,
	Detachment,
	UnitAbility,
	UnitKeywords,
} from "@/catalogue/types";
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

/** A rule of a detachment that a unit has, because some of its parts have the keywords that it's for. */
export interface UnitRule {
	detachment: BattleDetachment;
	/** Where it is in the abilities of the detachment. */
	index: number;
	ability: UnitAbility;
	/** Those that have it, or the characters that give it to the unit if it's a rule for leading one. */
	parts: BattlePart[];
	active: boolean;
}

/** Whether a rule of a detachment works. Those that depend on what happens in the game start switched off. */
export function isActive(
	{ abilities, switched }: BattleDetachment,
	index: number,
): boolean {
	return switched?.[index] ?? !abilities[index]?.optional;
}

/** Switches a rule of a detachment on or off, which is only remembered where that isn't how it starts. */
export function switchRule(
	detachment: BattleDetachment,
	index: number,
	active: boolean,
): BattleDetachment {
	const { switched, ...rest } = detachment;
	const changed: Record<number, boolean> = { ...switched, [index]: active };
	if (active === !detachment.abilities[index]?.optional) delete changed[index];
	return Object.keys(changed).length > 0
		? { ...rest, switched: changed }
		: rest;
}

/** The rules of the detachments that a unit has, in the order of the detachments. */
export function getUnitRules(
	unit: BattleUnit,
	detachments: BattleDetachment[],
): UnitRule[] {
	if (detachments.length === 0) return [];

	const keywords = new Map(
		unit.parts.map((part) => [part.id, getKeywords(part, detachments)]),
	);
	return detachments.flatMap((detachment) =>
		detachment.abilities.flatMap((ability, index) => {
			const parts = unit.parts.filter((part) =>
				isFor(ability, keywords.get(part.id) ?? []),
			);
			// Only the characters that lead the unit can give it a rule for leading one.
			const holders = ability.leading
				? parts.filter((part) => part !== unit.parts[0])
				: parts;
			return holders.length > 0
				? {
						detachment,
						index,
						ability,
						parts: holders,
						active: isActive(detachment, index),
					}
				: [];
		}),
	);
}

/** The rules that change this side of a fight for this type of attack, which the player can switch. */
export function getRuleSwitches(
	unit: BattleUnit,
	detachments: BattleDetachment[],
	side: Ability["side"],
	type: AttackType,
): UnitRule[] {
	return getUnitRules(unit, detachments).filter(
		({ ability }) =>
			ability.side === side &&
			ability.effects.some(({ when }) => !when?.attack || when.attack === type),
	);
}

/**
 * Adds what the detachments of the army do for a unit: the keywords that they give its parts, and their rules that
 * work, as abilities. A rule that only some parts have the keywords for is theirs alone, like an ability of a single
 * model, so it only changes their attacks, or the attacks against their models.
 */
export function addDetachments(
	unit: BattleUnit,
	detachments: BattleDetachment[],
): BattleUnit {
	if (detachments.length === 0) return unit;

	const abilities = getUnitRules(unit, detachments)
		.filter(({ active }) => active)
		.flatMap(({ detachment, index, ability, parts }): BattleAbility[] => {
			const { keywords, excluded, ...rest } = ability;
			const id = `${detachment.id}-${index}`;
			const [first] = parts;
			if (first && (ability.leading || isWholeUnit(unit, ability, parts))) {
				return [{ ...rest, id, partId: first.id, active: true }];
			}
			return parts.map((part) => ({
				...rest,
				id: `${id}-${part.id}`,
				partId: part.id,
				single: true,
				active: true,
			}));
		});
	const parts = unit.parts.map((part) => {
		const keywords = getKeywords(part, detachments);
		return keywords.length === part.keywords.length
			? part
			: { ...part, keywords };
	});
	return { ...unit, parts, abilities: [...unit.abilities, ...abilities] };
}

function isWholeUnit(
	unit: BattleUnit,
	ability: UnitAbility,
	parts: BattlePart[],
): boolean {
	return !ability.single && parts.length === unit.parts.length;
}

/** Keeps the detachments that the unit's army can still use, with their latest rules. */
export function refreshDetachments(
	used: BattleDetachment[],
	usable: Detachment[],
): BattleDetachment[] {
	const fresh = used.flatMap((old) => {
		const detachment = usable.find(({ id }) => id === old.id);
		if (!detachment) return [];

		const refreshed: BattleDetachment = old.switched
			? { ...detachment, switched: old.switched }
			: detachment;
		return JSON.stringify(refreshed) === JSON.stringify(old) ? old : refreshed;
	});
	return fresh.length === used.length &&
		fresh.every((detachment, index) => detachment === used[index])
		? used
		: fresh;
}

/** The keywords of a part, together with those that the detachments give it. */
function getKeywords(
	part: BattlePart,
	detachments: BattleDetachment[],
): string[] {
	const granted = detachments
		.flatMap(({ grants }) => grants ?? [])
		.filter(
			(grant) =>
				!part.keywords.includes(grant.keyword) && isFor(grant, part.keywords),
		)
		.map(({ keyword }) => keyword);
	return granted.length > 0
		? [...new Set([...part.keywords, ...granted])]
		: part.keywords;
}

/** Whether a rule is for a unit with these keywords. */
export function isFor(
	{ keywords, excluded }: UnitKeywords,
	unitKeywords: string[],
): boolean {
	const known = new Set(unitKeywords.map(normalize));
	return (
		(!keywords || keywords.some((keyword) => hasKeywords(known, keyword))) &&
		!excluded?.some((keyword) => hasKeywords(known, keyword))
	);
}

/**
 * Whether a unit has all of the keywords in a name such as "ADEPTUS ASTARTES VEHICLE", which rules give as one:
 * "ADEPTUS ASTARTES" and "VEHICLE".
 */
function hasKeywords(known: Set<string>, name: string): boolean {
	const words = normalize(name).split(" ");
	// Whether the words up to each one are made of whole keywords.
	const isSplit = [true];
	for (let end = 1; end <= words.length; end++) {
		isSplit[end] = isSplit.some(
			(isWhole, start) =>
				isWhole && known.has(words.slice(start, end).join(" ")),
		);
	}
	return isSplit[words.length] === true;
}

/** Keywords as rules name them, which can be plural, as in "WAR DOGS" for "WAR DOG". */
function normalize(keyword: string): string {
	return keyword
		.toUpperCase()
		.replaceAll("’", "'")
		.split(/\s+/)
		.filter(Boolean)
		.map((word) =>
			word.length > 3 && word.endsWith("S") ? word.slice(0, -1) : word,
		)
		.join(" ");
}
