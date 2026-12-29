import type { Amount, ModelProfile, Wargear, Weapon } from "../types";
import { type CarriedWargear, readAbility } from "./abilities";
import {
	findItems,
	getAlternatives,
	type Item,
	parseOptions,
	type WargearOption,
	without,
} from "./options";
import { getCurrentDatasheets, groupBy, type Row, type Tables } from "./tables";
import { capitalise, findNames, normaliseName, toPlainText } from "./text";
import { groupProfiles, parseLoadouts } from "./weapons";

/** A weapon of the datasheet, with what models give up for it. */
type DatasheetWeapon = Pick<Weapon, "name" | "type" | "replaces">;

/** Wargear that a faction's rules describe once for all of its units, such as the drones of the T'au Empire. */
export interface FactionWargear {
	/** The id of the faction, as in the Factions table. */
	faction: string;
	name: string;
	/** Its rules, as plain text. */
	description: string;
	/** Its weapons, as rows like those of the Datasheets_wargear table. */
	weapons: Row<"Datasheets_wargear">[];
}

/** The heading of a piece of wargear on a faction's page, such as "GUN DRONE". */
const HEADING = /<p\b[^>]*class="impact18\b[^"]*"[^>]*>([\s\S]*?)<\/p>/g;
const WEAPON_TABLE = /<table\b[^>]*class="wTable"[\s\S]*?<\/table>/g;
/** The headers of a weapon table, such as "RANGED WEAPONS", and the rows of the weapons under them. */
const WEAPON_ROWS =
	/<div\b[^>]*class="[^"]*dsHeader[^"]*"[^>]*>([^<]*)<\/div>|<tr\b[^>]*class="dsWeaponRow"[^>]*>([\s\S]*?)<\/tr>/g;

/**
 * Reads the wargear that a faction's page describes for all of its units, which the data export leaves out,
 * such as the drones on the page of the T'au Empire.
 */
export function readFactionWargear(
	html: string,
	faction: string,
): FactionWargear[] {
	const page = html.replace(
		/<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>/g,
		"",
	);
	const headings = [...page.matchAll(HEADING)];
	return headings.flatMap((heading, index) => {
		const name = toPlainText(heading[1] ?? "");
		if (!name) return [];

		// Each piece of wargear goes on until the next one, or until the next part of the page.
		const start = heading.index + heading[0].length;
		const next = headings[index + 1]?.index ?? page.length;
		const part = page.indexOf("<h2", start);
		const body = page
			.slice(start, part === -1 ? next : Math.min(next, part))
			// The story of the wargear isn't part of its rules.
			.replace(/<p\b[^>]*class="[^"]*ShowFluff[^"]*"[^>]*>[\s\S]*?<\/p>/g, "");
		return {
			faction,
			name: capitalise(name.toLowerCase()),
			description: toPlainText(body.replace(WEAPON_TABLE, " ")),
			weapons: [...body.matchAll(WEAPON_TABLE)].flatMap(([table]) =>
				readWeaponTable(table),
			),
		};
	});
}

/** Reads a table of weapons like those of the datasheets, as rows like those of Datasheets_wargear. */
function readWeaponTable(table: string): Row<"Datasheets_wargear">[] {
	const rows: Row<"Datasheets_wargear">[] = [];
	let type = "Ranged";
	for (const [, header, row] of table.matchAll(WEAPON_ROWS)) {
		if (header !== undefined) {
			if (/melee weapons/i.test(header)) type = "Melee";
			if (/ranged weapons/i.test(header)) type = "Ranged";
			continue;
		}

		const [first = "", ...cells] = [
			...(row ?? "").matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g),
		].map(([, cell = ""]) => cell);
		const name = toPlainText(
			first.match(/<b\b[^>]*class="dsWeaponName"[^>]*>([\s\S]*?)<\/b>/)?.[1] ??
				"",
		);
		// Each ability of the weapon, such as "twin-linked", has a box of its own.
		const keywords = first
			.split(/<span\b[^>]*class="kwbw\b[^"]*"[^>]*>/)
			.slice(1)
			.map(toPlainText)
			.filter(Boolean);
		const [range = "", A = "", BS_WS = "", S = "", AP = "", D = ""] =
			cells.map(toPlainText);
		if (!name) continue;
		rows.push({
			name,
			description: keywords.join(", "),
			type,
			range,
			A,
			BS_WS,
			S,
			AP,
			D,
		});
	}
	return rows;
}

/**
 * Returns what the wargear options offer that no datasheet describes, as names that normaliseName() gives,
 * by the faction that offers it. Some factions describe such wargear on their page, like the T'au Empire.
 */
export function findUndescribedWargear(tables: Tables): Map<string, string[]> {
	const weapons = groupBy(tables.Datasheets_wargear, "datasheet_id");
	const abilities = groupBy(tables.Datasheets_abilities, "datasheet_id");
	const options = groupBy(tables.Datasheets_options, "datasheet_id");
	const abilityNames = getAbilityNames(tables.Abilities);

	const found = new Map<string, Set<string>>();
	for (const { id = "", faction_id: faction = "" } of getCurrentDatasheets(
		tables,
	)) {
		const described = getDescribedNames(
			weapons.get(id) ?? [],
			abilities.get(id) ?? [],
			abilityNames,
		);
		for (const { item } of getOfferedItems(options.get(id) ?? [], [])) {
			if (isDescribed(item, described)) continue;
			const names = found.get(faction) ?? new Set();
			found.set(faction, names.add(normaliseName(item.name)));
		}
	}
	return new Map([...found].map(([faction, names]) => [faction, [...names]]));
}

/** The names of abilities that datasheets refer to by their id. */
export function getAbilityNames(
	abilities: Row<"Abilities">[],
): Map<string, string> {
	return new Map(abilities.map((row) => [row.id ?? "", row.name ?? ""]));
}

/** The names of the weapons and abilities that a datasheet describes itself. */
export function getDescribedNames(
	weapons: Row<"Datasheets_wargear">[],
	abilities: Row<"Datasheets_abilities">[],
	abilityNames: Map<string, string>,
): string[] {
	return [
		...weapons.map((row) => toPlainText(row.name ?? "").split(" - ")[0] ?? ""),
		...abilities.map((row) =>
			toPlainText(abilityNames.get(row.ability_id ?? "") ?? row.name ?? ""),
		),
	].filter(Boolean);
}

/**
 * Returns the wargear of its faction that a datasheet's options offer, if it changes a fight, such as gun and
 * shield drones, and the weapons that it comes with. Those go after the other weapons of the unit.
 *
 * @param described The names of the datasheet's own weapons and abilities, which it has rules for already.
 */
export function importWargear(
	options: Row<"Datasheets_options">[],
	models: ModelProfile[],
	definitions: FactionWargear[],
	described: string[],
): { wargear: Wargear[]; weapons: Weapon[] } {
	const wargear: Wargear[] = [];
	const weapons: Weapon[] = [];
	for (const { item, option, index } of getOfferedItems(options, models)) {
		const definition = definitions.find(
			({ name }) => normaliseName(name) === normaliseName(item.name),
		);
		const isTaken = wargear.some(({ name }) => name === definition?.name);
		if (!definition || isTaken || isDescribed(item, described)) continue;
		if (!option.takers) continue;

		// Like a marker drone, wargear can do something that doesn't change a fight.
		const abilities = readAbility(
			definition.name,
			definition.description,
		).filter(({ effects }) => effects.length > 0);
		const own = groupProfiles(definition.weapons);
		if (abilities.length === 0 && own.length === 0) continue;

		// How many items each choice gives, at most, such as 2 in "up to 2 missile drones".
		const most = Math.max(
			1,
			...option.choices.map((choice) =>
				choice.reduce((sum, { count }) => sum + count, 0),
			),
		);
		const repeats = option.repeats && !item.unique;
		wargear.push({
			name: definition.name,
			abilities,
			limit: {
				option: index,
				// Each choice can only be made once, whoever makes it.
				takers: option.oncePerUnit ? { count: 1 } : option.takers,
				each: (repeats ? option.picks : 1) * item.count,
				room: option.picks * most,
			},
		});
		weapons.push(
			...own.map((weapon) => ({
				...weapon,
				// A drone's only weapon is best known by the name of the drone.
				name:
					own.length === 1
						? definition.name
						: `${definition.name} (${weapon.name})`,
				used: models.map(() => 0),
				replaces: [],
				wargear: definition.name,
			})),
		);
	}
	return { wargear, weapons };
}

/** Everything that options which are understood offer, with the option and its place in the list. */
function getOfferedItems(
	options: Row<"Datasheets_options">[],
	models: ModelProfile[],
) {
	return parseOptions(options, models).options.flatMap((option, index) =>
		option.kind === "other"
			? []
			: option.choices.flat().map((item) => ({ item, option, index })),
	);
}

function isDescribed(item: Item, described: string[]): boolean {
	return findNames(item.name, described).length > 0;
}

/**
 * Gives the wargear of a datasheet that only changes the model that has it, such as a shield generator, the
 * limits of its options: who can take it, and what it shares room with. Models have it from the start if
 * the loadout says so, such as every Bullgryn's slabshield, and some options replace it. Models can give up
 * weapons for it, and take others with it, such as the thunder hammer that comes with a storm shield.
 */
export function importCarriedWargear(
	carried: CarriedWargear[],
	options: Row<"Datasheets_options">[],
	loadout: string,
	models: ModelProfile[],
	weapons: DatasheetWeapon[],
): Wargear[] {
	const parsed = parseOptions(options, models).options;
	const loadouts = parseLoadouts(loadout, models);

	return carried.map(({ name, abilities, pooled }, index) => {
		const isThis = (item: Item) => isSameName(item.name, name);
		const offers = parsed.flatMap((option, place) =>
			option.kind !== "other" &&
			option.choices.some((choice) => choice.some(isThis))
				? { option, place }
				: [],
		);
		// The option that gives the most room, which the wargear shares with what else it offers.
		const [offer] = offers.sort((a, b) => b.option.picks - a.option.picks);
		// What the models have from the start shares the room of the option that replaces it.
		const replacing = parsed.findIndex(
			(option) =>
				option.kind === "swap" &&
				findNames(option.given, [name]).length > 0 &&
				option.choices.some((choice) =>
					choice.some((item) =>
						carried.some((other) => isSameName(item.name, other.name)),
					),
				),
		);
		const standard = getStandard(name, loadouts, models);
		const place = offer?.place ?? (replacing >= 0 ? replacing : -1 - index);
		const option: WargearOption | undefined = parsed[place];

		return {
			name,
			abilities,
			limit: {
				option: place,
				takers: offer?.option.takers ??
					(standard?.length === 1 ? standard[0] : undefined) ?? {
						count: 1,
						per: 1,
					},
				// Two of the same don't do more than one.
				each: 1,
				room: option?.picks ?? 1,
			},
			...(pooled && { pooled }),
			...(standard && { standard }),
			...getReplaced(name, offers, carried, weapons),
		};
	});
}

/** How many models have the wargear from the start, by the loadout, or nothing if none do. */
function getStandard(
	name: string,
	loadouts: ReturnType<typeof parseLoadouts>,
	models: ModelProfile[],
): Amount[] | undefined {
	const shares = models.map((_, index) =>
		loadouts.reduce(
			(sum, { shares, items }) =>
				items.some((item) => isSameName(item.name, name))
					? sum + (shares[index] ?? 0)
					: sum,
			0,
		),
	);
	if (shares.every((share) => share >= 1)) return [{ count: 1, per: 1 }];
	const amounts = shares.flatMap((share, model) => {
		if (share >= 1) return { count: 1, model };
		// "1 model is equipped with" gives some of the models of a kind.
		const count = Math.round(share * (models[model]?.count ?? 0));
		return count > 0 ? { count } : [];
	});
	return amounts.length > 0 ? amounts : undefined;
}

/**
 * What a model gives up for the wargear: other wargear, such as a slabshield for a brute shield, and weapons,
 * such as a kustom shoota for paired krumpas. Also the weapons that come with it.
 */
function getReplaced(
	name: string,
	offers: { option: WargearOption }[],
	carried: CarriedWargear[],
	weapons: DatasheetWeapon[],
): Pick<Wargear, "replaces" | "comesWith"> {
	const others = carried
		.map((other) => other.name)
		.filter((other) => other !== name);
	const swap = getWeaponSwap(name, offers, weapons);
	const replaces = [
		...new Set(
			offers.flatMap(({ option }) =>
				option.kind === "swap" ? findNames(option.given, others) : [],
			),
		),
		...(swap?.replaces ?? []),
	];
	return {
		...(replaces.length > 0 && { replaces }),
		...(swap && swap.comesWith.length > 0 && { comesWith: swap.comesWith }),
	};
}

/**
 * Returns the weapons that a model gives up for the wargear, and those that it takes with it, such as the
 * thunder hammer that comes with a storm shield in place of lightning claws. Weapons that come with it give up
 * what they replace themselves. Nothing is returned if the choices that offer it leave the models different
 * weapons, such as a storm shield with a boltgun or with a power weapon, because it isn't known which.
 */
function getWeaponSwap(
	name: string,
	offers: { option: WargearOption }[],
	weapons: DatasheetWeapon[],
): { replaces: string[]; comesWith: string[] } | undefined {
	const names = weapons
		.map((weapon) => weapon.name)
		.filter((weapon) => !isSameName(weapon, name));
	const swaps = offers.flatMap(({ option }) =>
		option.choices.flatMap((choice, place) => {
			if (!choice.some((item) => isSameName(item.name, name))) return [];
			const taken = findItems(option.texts[place] ?? "", names);
			// Options that let models be equipped with more don't give up anything.
			return getAlternatives(option.given, names).map((given) => {
				const comesWith = [...new Set(without(taken, given))];
				const replaces = [...new Set(without(given, taken))].filter(
					(weapon) =>
						!weapons.some(
							(other) =>
								comesWith.includes(other.name) &&
								other.replaces.includes(weapon),
						),
				);
				return { replaces, comesWith };
			});
		}),
	);

	const [first, ...others] = swaps;
	const isSame = (swap: typeof first) =>
		JSON.stringify(swap) === JSON.stringify(first);
	return first && others.every(isSame) ? first : undefined;
}

function isSameName(text: string, name: string): boolean {
	return normaliseName(text) === normaliseName(name);
}
