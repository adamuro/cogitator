import type { AttackType } from "@/simulation/types";
import type { Ability, Weapon } from "../types";
import type { Row } from "./tables";
import { capitalise, normaliseName, toPlainText } from "./text";

/** Weapons with their names as they are in the catalogue, by how those can be compared. */
export type WeaponNames = ReadonlyMap<
	string,
	{
		name: string;
		/** Missing if there are weapons of both types with the name. */
		type?: AttackType;
	}
>;

const TYPES: Record<string, AttackType> = { Ranged: "ranged", Melee: "melee" };

/** The weapons of a datasheet that a rule can name, by their types. */
export type OwnWeapons = Pick<Weapon, "name" | "type">[];

/**
 * The weapons that a rule names, which follow "weapons" in its text once they're marked: "this model's weapons «Doomsday
 * cannon» have the [DEVASTATING WOUNDS] ability".
 */
const MARK = / «([^»]*)»/g;

/** The most words that a name has. */
const MAX_WORDS = 7;

/** Whose weapons they are, as in "this model's" or "an attack with a". One of several is too few to tell which. */
const OWNER =
	/(?<!\bone of )(?:\b(?:(?:this|that|your) (?:unit|model)|the bearer(?:'s unit)?)'s|\bits):? $|\battacks? with (?:an?|their) $|\bmodel in this unit is equipped with 2 $/i;
const WEAPONS = /^ (?:(melee|ranged) )?weapons?\b/i;
/** Words that are about any weapon, although names can end with them, such as "Close combat weapon". */
const ANY_WEAPON = /^(?:(?:melee|ranged|psychic) )*weapon$/;
const EQUIPPED = /^ equipped by\b/i;
/** "Reaper chain-cleaver - strike profile" */
const PROFILE = /^ - ([a-z]+) profile\b/i;
/** The last one that the rule has named, as in "each time this model makes an attack with that weapon". */
const THAT_WEAPON = /\battack with that weapon\b/gi;
const SEPARATOR = /^(?:,? and |, )(?:the )?/;

/** All of the datasheet's melee weapons but those that the rule has named, as in "Other melee weapons have +1 D". */
const OTHERS = /\b(?:other melee weapons|those two weapons)\b/i;
/** "If this model is equipped with two melee weapons in addition to its close combat weapon" isn't about the latter. */
const BESIDES = / in addition to its (?:melee )?weapons «[^»]*»/i;

/**
 * Returns the names of the weapons of every datasheet, to find the ones that rules mention. Rules can leave out how a
 * name starts, as in "your model's Wailing Doom" for "The Wailing Doom".
 */
export function getWeaponNames(
	wargear: Row<"Datasheets_wargear">[],
): WeaponNames {
	const weapons = new Map<string, { name: string; type?: AttackType }>();
	for (const row of wargear) {
		const [written = ""] = toPlainText(row.name ?? "").split(" - ");
		const name = normaliseName(written);
		const type = TYPES[row.type ?? ""];
		for (const key of new Set([name, name.replace(/^the /, "")])) {
			if (!key) continue;
			const known = weapons.get(key);
			const isSame = !known || known.type === type;
			weapons.set(key, {
				name: capitalise(written),
				...(type && isSame && { type }),
			});
		}
	}
	return weapons;
}

/** Says which attacks an ability is for, if all of the weapons that it names are of one type. */
export function addAttack<T extends Ability>(
	ability: T,
	all: WeaponNames,
	own: OwnWeapons = [],
): T {
	const types = new Set(
		(ability.weapon?.split("/") ?? []).flatMap((written) => {
			// Without the profile, as in "Reaper chain-cleaver - strike"
			const name = normaliseName(written.replace(/ - .*$/, ""));
			const found = own.filter((weapon) => normaliseName(weapon.name) === name);
			return found.length > 0
				? found.map(({ type }) => type)
				: all.get(name)?.type;
		}),
	);
	const [attack] = types;
	if (!attack || types.size > 1) return ability;
	return {
		...ability,
		effects: ability.effects.map((effect) => ({
			...effect,
			when: { attack, ...effect.when },
		})),
	};
}

/**
 * Marks the weapons that a rule names, so that it reads like one about "weapons".
 * @param all The names of every weapon that other models of the unit can have.
 * @param own The weapons of the datasheet whose rule it is, if it belongs to one.
 */
export function markWeapons(
	text: string,
	all: WeaponNames,
	own: OwnWeapons = [],
): string {
	const marked = markNames(text, (name) => findWeapon(name, all, own)).replace(
		THAT_WEAPON,
		(words, offset: number, whole: string) => {
			const name = getMarked(whole.slice(0, offset)).at(-1);
			return name ? `attack with its weapons «${name}»` : words;
		},
	);
	const melee = own.filter(({ type }) => type === "melee");
	const named = new Set(getMarked(marked).map(normaliseName));
	const others = melee.flatMap(({ name }) =>
		named.has(normaliseName(name)) ? [] : name,
	);
	if (others.length === 0 || !OTHERS.test(marked)) return marked;
	return marked
		.replace(BESIDES, "")
		.replace(
			OTHERS,
			(words) =>
				`${/^other/i.test(words) ? "" : "this model's "}melee weapons «${others.join("/")}»`,
		);
}

/** Marks the names where a rule says whose weapons they are, or what those have. */
function markNames(
	text: string,
	find: (name: string) => string | undefined,
): string {
	let marked = "";
	let from = 0;
	for (const { index } of text.matchAll(/(?<![^\s(])[\p{L}\d]/gu)) {
		if (index < from) continue;
		const named = readNames(text.slice(index), find);
		if (!named) continue;

		const before = text.slice(0, index);
		const after = text.slice(index + named.length);
		const [noun = "", type] = WEAPONS.exec(after) ?? [];
		const rest = after.slice(noun.length);
		const isOwned = OWNER.test(before);
		const isTheirs = /\bcharacteristics? of $/i.test(before);
		const isSubject = noun && /(?:^|[.:;] )$/.test(before);
		if (
			!isOwned &&
			!isTheirs &&
			!EQUIPPED.test(rest) &&
			!(isSubject && /^ ha(?:s|ve)\b/.test(rest))
		) {
			continue;
		}

		marked += `${text.slice(from, index)}${isTheirs ? "this model's " : ""}${type ? `${type} ` : ""}weapons «${named.names.join("/")}»`;
		from = text.length - rest.length;
	}
	return marked + text.slice(from);
}

/** The names of the weapons that are marked in a text. */
function getMarked(text: string): string[] {
	return [...text.matchAll(MARK)].flatMap(([, names = ""]) => names.split("/"));
}

/** "An attack with its weapons «D-cannon»" is any attack, once it's known which weapons the sentence is about. */
const ATTACK_WITH =
	/(?<=\battacks?) with (?:(?:an?|its|their|this (?:unit|model)'s|the bearer's) )(?:(?:melee|ranged) )?weapons «[^»]*»/gi;
/** "Attacks made with this model's weapons «Kustom krumpa»" */
const ATTACKS_MADE_WITH = /\battacks made with (?=[^.«]*\bweapons «)/gi;
/** "Add 2 to the Attacks characteristic of this model's weapons «Reaper chain-cleaver - sweep»", after the same for others. */
const OWN_WEAPONS =
	/ of (?:this model|this unit|the bearer)'s (?:(?:melee|ranged) )?weapons «[^»]*»/gi;

/**
 * Takes the marks out of a sentence, and returns the weapons that it's about, such as "Fidelis/Lance of Illumination".
 * The rest of a sentence, which is about other weapons than its start, has the same attacks apart from that.
 */
export function takeWeapons(sentence: string): {
	text: string;
	weapon?: string;
} {
	const names = new Set(getMarked(sentence));
	if (names.size === 0) return { text: sentence };
	const isRest = /^(?:add|subtract|improve|worsen) /.test(sentence);
	const text = [
		...(isRest ? [OWN_WEAPONS] : []),
		ATTACK_WITH,
		ATTACKS_MADE_WITH,
		MARK,
	].reduce((rest, pattern) => rest.replace(pattern, ""), sentence);
	return { text, weapon: [...names].join("/") };
}

/** Reads as many names as follow each other at the start of a text, as in "bolt pistols, boltguns and combi-bolters". */
function readNames(
	text: string,
	find: (name: string) => string | undefined,
): { names: string[]; length: number } | undefined {
	const names: string[] = [];
	let length = 0;
	let next = readName(text, find);
	while (next) {
		names.push(next.name);
		length += next.length;
		const rest = text.slice(length);
		const separator = SEPARATOR.exec(rest)?.[0] ?? "";
		next = separator ? readName(rest.slice(separator.length), find) : undefined;
		if (next) length += separator.length;
	}
	return names.length > 0 ? { names, length } : undefined;
}

/** Reads the longest name that a text starts with, and the profile if the rule is about one. */
function readName(
	text: string,
	find: (name: string) => string | undefined,
): { name: string; length: number } | undefined {
	const words = text.split(" ", MAX_WORDS);
	for (let count = words.length; count > 0; count--) {
		const written = words
			.slice(0, count)
			.join(" ")
			.replace(/[ .,:;-]+$/, "");
		const name = find(written);
		if (!name) continue;

		const [rest = "", profile] = PROFILE.exec(text.slice(written.length)) ?? [];
		return {
			name: profile ? `${name} - ${profile}` : name,
			length: written.length + rest.length,
		};
	}
	return undefined;
}

/**
 * Finds a weapon by how a rule names it, which can be in the plural, or the end of the only name that fits, such as
 * "Lightning Claws" for "Twin Lightning Claws".
 */
function findWeapon(
	written: string,
	all: WeaponNames,
	own: OwnWeapons,
): string | undefined {
	const name = normaliseName(written);
	if (!name || ANY_WEAPON.test(name)) return undefined;
	const exact = own.find((weapon) => normaliseName(weapon.name) === name);
	if (exact) return exact.name;
	const similar = new Set(
		own.flatMap((weapon) =>
			normaliseName(weapon.name).endsWith(` ${name}`) ? weapon.name : [],
		),
	);
	return similar.size === 1 ? [...similar][0] : all.get(name)?.name;
}
