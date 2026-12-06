import { averageDice, isDice, parseDice } from "@/simulation/dice";
import { getWoundRoll } from "@/simulation/resolve";
import type { AttackType, WeaponProfile } from "@/simulation/types";
import type { ModelProfile, Weapon } from "../types";
import type { Row } from "./tables";
import { capitalise, findNames, normaliseName, toPlainText } from "./text";

/** Models that carry the same weapons. */
interface Loadout {
	/** The share of each type of model that has this loadout, from 0 to 1. */
	shares: number[];
	items: { name: string; count: number }[];
}

/** A weapon that can be taken, and what has to be given for it, if anything. */
interface Swap {
	given: string;
	taken: string;
}

export function importWeapons(
	wargear: Row[],
	options: Row[],
	loadout: string,
	models: ModelProfile[],
): Weapon[] {
	const weapons = groupProfiles(wargear).map((weapon) => ({
		...weapon,
		used: models.map(() => 0),
	}));

	const swaps = options.map(parseSwap);
	const loadouts = parseLoadouts(loadout, models);
	const names = weapons.map(({ name }) => name);
	for (const { shares, items } of correctNames(loadouts, names, swaps)) {
		for (const { weapon, count } of getUsedWeapons(items, weapons)) {
			weapon.used = weapon.used.map(
				(used, index) => used + count * (shares[index] ?? 0),
			);
		}
	}

	// Models that no loadout mentions are equipped like the others.
	const isEquipped = (index: number) => weapons.some(({ used }) => used[index]);
	const equipped = models.findIndex((_, index) => isEquipped(index));

	return weapons.map((weapon) => ({
		...weapon,
		used: weapon.used.map((used, index) =>
			isEquipped(index) ? used : (weapon.used[equipped] ?? 0),
		),
		replaces: getReplaced(weapon, weapons, swaps),
	}));
}

/** Combines the profiles of weapons such as "Plasma Pistol - Standard" into one weapon. */
function groupProfiles(wargear: Row[]): Omit<Weapon, "used" | "replaces">[] {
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

function importProfile(row: Row): WeaponProfile | null {
	const { A: attacks = "", D: damage = "" } = row;
	if (!isDice(attacks) || !isDice(damage)) return null;

	const skill = Number.parseInt(row.BS_WS ?? "");
	const range = Number.parseInt(row.range ?? "");
	return {
		...(range && { range }),
		attacks,
		// Some weapons that hit automatically have a 7 here.
		...(skill <= 6 && { skill }),
		// Weapons without a Strength count as Strength 1.
		strength: Number.parseInt(row.S ?? "") || 1,
		ap: Math.abs(Number.parseInt(row.AP ?? "") || 0),
		damage,
		keywords: toPlainText(row.description ?? "")
			.toUpperCase()
			.split(/, ?/)
			.filter(Boolean),
	};
}

/** Reads texts such as "Every model is equipped with: bolt pistol; boltgun." */
function parseLoadouts(html: string, models: ModelProfile[]): Loadout[] {
	// A list can continue on the next line.
	return html.split(/(?<!;)<br\s*\/?>/).flatMap((line) => {
		const match = toPlainText(line).match(
			/^(.+?) (?:is|are)(?: both| additionally)? equipped with:? ?(.+?)\.?$/,
		);
		if (!match) return [];

		const [, owner = "", equipment = ""] = match;
		const owners = findNames(
			owner,
			models.map(({ name }) => name),
		);
		const count = Number.parseInt(owner);

		return {
			shares: models.map((model) => {
				if (owners.length > 0 && !owners.includes(model.name)) return 0;
				return count ? Math.min(1, count / Math.max(1, model.count)) : 1;
			}),
			items: equipment.split(/[;,] ?/).map((item) => ({
				// Some loadouts mention a profile too, such as "Kannon - Shell".
				name: item.split(" - ")[0] ?? item,
				count: Number.parseInt(item) || 1,
			})),
		};
	});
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

/** Models shoot with all of their weapons except pistols, and fight with their best weapon. */
function getUsedWeapons(
	items: Loadout["items"],
	weapons: Omit<Weapon, "replaces">[],
) {
	const carried = weapons.flatMap((weapon) => {
		const item = items.find(
			({ name }) => withoutSpaces(name) === withoutSpaces(weapon.name),
		);
		return item ? { weapon, count: item.count } : [];
	});

	const ranged = carried.filter(({ weapon }) => weapon.type === "ranged");
	const pistols = ranged.filter(({ weapon }) => isPistol(weapon));

	const melee = carried.filter(({ weapon }) => weapon.type === "melee");
	const extra = melee.filter(({ weapon }) => hasExtraAttacks(weapon));
	const [best] = melee
		.filter((item) => !extra.includes(item))
		.sort((a, b) => getPower(b.weapon) - getPower(a.weapon));

	return [
		...(pistols.length < ranged.length
			? ranged.filter((item) => !pistols.includes(item))
			: pistols),
		...extra,
		...(best ? [{ ...best, count: 1 }] : []),
	];
}

/** Reads options such as "This model's bolt pistol can be replaced with 1 plasma pistol." */
function parseSwap({ description = "" }: Row): Swap {
	const text = toPlainText(description);
	const match = text.match(
		/(?:(?:have|has) (?:their|its|his|her) |replace (?:their|its|his|her) |s?' ?s? )(.+?) (?:(?:can (?:each )?be )?replaced )?with (.+)/,
	);
	return { given: match?.[1] ?? "", taken: match?.[2] ?? text };
}

function getReplaced(
	weapon: Omit<Weapon, "replaces">,
	weapons: Omit<Weapon, "replaces">[],
	swaps: Swap[],
): string[] {
	const names = weapons.map(({ name }) => name);
	const alternatives = weapons
		.filter(({ type, name }) => type === weapon.type && name !== weapon.name)
		.map(({ name }) => name);

	const replaced = swaps
		.filter(({ taken }) => findNames(taken, names).includes(weapon.name))
		.flatMap(({ given }) => findNames(given, alternatives));
	return [...new Set(replaced)];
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
