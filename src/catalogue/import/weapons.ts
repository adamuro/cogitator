import { averageDice, isDice, parseDice } from "@/simulation/dice";
import { matchesKeywords } from "@/simulation/keywords";
import { getWoundRoll } from "@/simulation/resolve";
import type { AttackType, WeaponProfile } from "@/simulation/types";
import type { ModelProfile, Weapon } from "../types";
import {
	type ChoiceSwap,
	getAdditions,
	getChoiceSwaps,
	getLimit,
	parseOptions,
	SWAP,
} from "./options";
import type { Row } from "./tables";
import { capitalise, findNames, normaliseName, toPlainText } from "./text";

/** Models that carry the same weapons. */
export interface Loadout {
	/** The share of each type of model that has this loadout, from 0 to 1. */
	shares: number[];
	items: { name: string; count: number }[];
}

/** A weapon that can be taken, and what has to be given for it, if anything. */
interface Swap {
	given: string;
	taken: string;
}

/** @param keywords Those of the unit, because Monsters and Vehicles can use pistols together with other weapons. */
export function importWeapons(
	wargear: Row<"Datasheets_wargear">[],
	options: Row<"Datasheets_options">[],
	loadout: string,
	models: ModelProfile[],
	keywords: string[] = [],
): Weapon[] {
	const isBig = matchesKeywords("MONSTER/VEHICLE", keywords);
	const weapons = groupProfiles(wargear).map((weapon) => ({
		...weapon,
		used: models.map(() => 0),
		carried: models.map(() => 0),
	}));

	const swaps = options.map(parseSwap);
	const loadouts = parseLoadouts(loadout, models);
	const names = weapons.map(({ name }) => name);
	for (const { shares, items } of correctNames(loadouts, names, swaps)) {
		const add = (counts: number[], count: number) =>
			counts.map((total, index) => total + count * (shares[index] ?? 0));
		const carried = getCarriedWeapons(items, weapons);
		for (const { weapon, count } of carried) {
			weapon.carried = add(weapon.carried, count);
		}
		for (const { weapon, count } of getUsedWeapons(carried, isBig)) {
			weapon.used = add(weapon.used, count);
		}
	}

	// Models that no loadout mentions are equipped like the others.
	const isEquipped = (index: number) => weapons.some(({ used }) => used[index]);
	const equipped = models.findIndex((_, index) => isEquipped(index));
	const share = (counts: number[]) =>
		counts.map((count, index) =>
			isEquipped(index) ? count : (counts[equipped] ?? 0),
		);

	const shared = weapons.map(({ used, carried, ...weapon }) => ({
		...weapon,
		used: share(used),
		carried: share(carried),
	}));
	const parsed = parseOptions(options, models);
	return shared.map(({ used, carried, ...weapon }) => {
		const limit = getLimit(weapon, shared, parsed, carried.some(Boolean));
		const choices = getChoiceSwaps(weapon, shared, parsed);
		// Only the weapons that options add use the room that they give, not those that replace others.
		const added = getAdditions(weapon, shared, parsed).filter(({ option }) =>
			choices.some((choice) => choice.option === option && choice.isAdded),
		);
		const comesWith = getShared(choices, ({ comesWith }) => comesWith);
		const comesInPlace = getShared(choices, ({ inPlace }) => inPlace).filter(
			(name) => comesWith.includes(name),
		);
		return {
			...weapon,
			used,
			// Most models use everything they carry, so it's only kept if it's different.
			...(carried.some((count, index) => count !== used[index]) && { carried }),
			replaces: [
				...new Set([
					...choices.flatMap(({ replaces }) => replaces),
					...getShared(choices, ({ others }) => others),
				]),
			],
			...(limit && { limit }),
			...(added.length > 0 && { added }),
			...(comesWith.length > 0 && { comesWith }),
			...(comesInPlace.length > 0 && { comesInPlace }),
		};
	});
}

/**
 * Returns what every choice that gives a weapon agrees on, such as the weapons that come with it. If the
 * choices disagree, such as a shuriken pistol with a diresword or with a power glaive, it isn't known which.
 */
function getShared(
	choices: ChoiceSwap[],
	get: (choice: ChoiceSwap) => string[],
): string[] {
	const [first, ...others] = choices.map((choice) => [...get(choice)].sort());
	const isSame = (other: string[]) =>
		JSON.stringify(other) === JSON.stringify(first);
	return first && others.every(isSame) ? first : [];
}

/** Combines the profiles of weapons such as "Plasma Pistol - Standard" into one weapon. */
export function groupProfiles(
	wargear: Row<"Datasheets_wargear">[],
): Omit<Weapon, "used" | "replaces">[] {
	const weapons: Omit<Weapon, "used" | "replaces">[] = [];
	for (const row of wargear) {
		const profile = importProfile(row);
		if (!profile) continue;

		const [name = "", profileName] = toPlainText(row.name ?? "").split(" - ");
		const type: AttackType = row.type === "Melee" ? "melee" : "ranged";
		if (profileName) profile.name = capitalise(profileName);

		const existing = weapons.find(
			(weapon) =>
				weapon.type === type &&
				normaliseName(weapon.name) === normaliseName(name),
		);
		if (existing) existing.profiles.push(profile);
		else weapons.push({ name: capitalise(name), type, profiles: [profile] });
	}
	return weapons;
}

function importProfile(row: Row<"Datasheets_wargear">): WeaponProfile | null {
	const { A: attacks = "", D: damage = "" } = row;
	if (!isDice(attacks) || !isDice(damage)) return null;

	const skill = Number.parseInt(row.BS_WS ?? "", 10);
	const range = Number.parseInt(row.range ?? "", 10);
	return {
		...(range && { range }),
		attacks,
		// Some weapons that hit automatically have a 7 here.
		...(skill <= 6 && { skill }),
		// Weapons without a Strength count as Strength 1.
		strength: Number.parseInt(row.S ?? "", 10) || 1,
		ap: Math.abs(Number.parseInt(row.AP ?? "", 10) || 0),
		damage,
		keywords: toPlainText(row.description ?? "")
			.toUpperCase()
			.split(/, ?/)
			.filter(Boolean),
	};
}

/** Reads texts such as "Every model is equipped with: bolt pistol; boltgun." */
export function parseLoadouts(html: string, models: ModelProfile[]): Loadout[] {
	// How much of each type of model the lines so far equip, for a line that equips "every other model".
	const equipped = models.map(() => 0);
	// A list can continue on the next line.
	return html.split(/(?<!;)<br\s*\/?>/).flatMap((line) => {
		const match = toPlainText(line).match(
			/^(.+?) (?:is|are)( both| additionally)? equipped with:? ?(.+?)\.?$/,
		);
		if (!match) return [];

		const [, owner = "", additionally, equipment = ""] = match;
		const owners = findNames(
			owner,
			models.map(({ name }) => name),
		);
		const count = readCount(owner);
		const isRest = !count && /\b(?:other|remaining)\b/i.test(owner);
		const shares = models.map((model, index) => {
			if (owners.length > 0 && !owners.includes(model.name)) return 0;
			if (isRest) return Math.max(0, 1 - (equipped[index] ?? 0));
			return count ? Math.min(1, count / Math.max(1, model.count)) : 1;
		});
		if (!additionally) {
			for (const [index, share] of shares.entries()) {
				equipped[index] = (equipped[index] ?? 0) + share;
			}
		}

		return {
			shares,
			items: equipment.split(/[;,] ?/).map((item) => ({
				// Some loadouts mention a profile too, such as "Kannon - Shell".
				name: item.split(" - ")[0] ?? item,
				count: Number.parseInt(item, 10) || 1,
			})),
		};
	});
}

const NUMBERS: Record<string, number> = {
	a: 1,
	an: 1,
	one: 1,
	two: 2,
	three: 3,
	four: 4,
	five: 5,
};

/** Reads how many models a line of a loadout is about, such as "1 Gun Servitor" or "One Navis Armsman". */
function readCount(owner: string): number {
	const [first = ""] = owner.toLowerCase().split(" ");
	return Number.parseInt(first, 10) || NUMBERS[first] || 0;
}

/**
 * Some loadouts use another name for a weapon, such as "force stave" for a "Magus stave".
 * These are the weapons that nobody would have otherwise.
 */
function correctNames(
	loadouts: Loadout[],
	names: string[],
	swaps: Swap[],
): Loadout[] {
	const carried = loadouts.flatMap(({ items }) =>
		items.map(({ name }) => withoutSpaces(name)),
	);
	const missing = names.filter(
		(name) =>
			!carried.includes(withoutSpaces(name)) &&
			!swaps.some(({ taken }) => findNames(taken, names).includes(name)),
	);
	const known = names.map(withoutSpaces);

	return loadouts.map((loadout) => ({
		...loadout,
		items: loadout.items.map((item) =>
			known.includes(withoutSpaces(item.name))
				? item
				: { ...item, name: findSimilar(item.name, missing) ?? item.name },
		),
	}));
}

/** Finds the name that has the most words in common. */
function findSimilar(name: string, names: string[]): string | undefined {
	const words = normaliseName(name).split(" ");
	const countWords = (other: string) =>
		words.filter((word) => normaliseName(other).includes(word)).length;
	return [...names].sort((a, b) => countWords(b) - countWords(a))[0];
}

/** Returns the weapons of a loadout, and how many of each. */
function getCarriedWeapons<T extends Pick<Weapon, "name">>(
	items: Loadout["items"],
	weapons: T[],
) {
	return weapons.flatMap((weapon) => {
		const item = items.find(
			({ name }) => withoutSpaces(name) === withoutSpaces(weapon.name),
		);
		return item ? { weapon, count: item.count } : [];
	});
}

/**
 * Models shoot with all of their weapons except pistols, which only Monsters and Vehicles use together with others, and
 * fight with their best weapon.
 */
function getUsedWeapons<T extends Pick<Weapon, "type" | "profiles">>(
	carried: { weapon: T; count: number }[],
	isBig: boolean,
) {
	const ranged = carried.filter(({ weapon }) => weapon.type === "ranged");
	const pistols = ranged.filter(({ weapon }) => isPistol(weapon));

	const melee = carried.filter(({ weapon }) => weapon.type === "melee");
	const extra = melee.filter(({ weapon }) => hasExtraAttacks(weapon));
	const [best] = melee
		.filter((item) => !extra.includes(item))
		.sort((a, b) => getPower(b.weapon) - getPower(a.weapon));

	return [
		...(pistols.length < ranged.length && !isBig
			? ranged.filter((item) => !pistols.includes(item))
			: ranged),
		...extra,
		...(best ? [{ ...best, count: 1 }] : []),
	];
}

/** Reads options such as "This model's bolt pistol can be replaced with 1 plasma pistol." */
function parseSwap({ description = "" }: Row<"Datasheets_options">): Swap {
	const text = toPlainText(description);
	const match = text.match(SWAP);
	return { given: match?.[1] ?? "", taken: match?.[2] ?? text };
}

/** Some texts mention a "las pistol" instead of a "laspistol". */
function withoutSpaces(name: string): string {
	return normaliseName(name).replaceAll(" ", "");
}

function isPistol(weapon: Pick<Weapon, "profiles">): boolean {
	return weapon.profiles.some(
		({ keywords }) =>
			keywords.includes("PISTOL") || keywords.includes("CLOSE-QUARTERS"),
	);
}

function hasExtraAttacks(weapon: Pick<Weapon, "profiles">): boolean {
	return weapon.profiles.some(({ keywords }) =>
		keywords.includes("EXTRA ATTACKS"),
	);
}

/** The average damage against a typical Space Marine. */
function getPower({ profiles }: Pick<Weapon, "profiles">): number {
	const powers = profiles.map(
		({ attacks, skill = 2, strength, ap, damage }) => {
			const hit = (7 - skill) / 6;
			const wound = (7 - getWoundRoll(strength, 4)) / 6;
			const unsaved = Math.min(6, 2 + ap) / 6;
			const woundsLost = Math.min(2, averageDice(parseDice(damage)));
			return (
				averageDice(parseDice(attacks)) * hit * wound * unsaved * woundsLost
			);
		},
	);
	return Math.max(...powers);
}
