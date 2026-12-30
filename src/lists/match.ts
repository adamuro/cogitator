import { getEnhancementOptions, setEnhancement } from "@/battle/enhancements";
import type { BattleUnit, BattleWeapon } from "@/battle/types";
import {
	combineUnits,
	createUnit,
	getWeaponCount,
	setModelCount,
	setWargearCount,
	setWeaponCount,
} from "@/battle/unit";
import { getWargearCount } from "@/battle/wargear";
import { canTake } from "@/catalogue/search";
import type {
	Catalogue,
	Detachment,
	DetailsCatalogue,
	Enhancement,
	Unit,
} from "@/catalogue/types";
import {
	countSameEnding,
	toBaseName,
	toKey,
	toLooseKey,
	toLooseWords,
} from "./names";
import type { ReadItem, ReadList, ReadUnit } from "./types";

/** A list whose names were looked up in the catalogue, with its units set up as the list has them. */
export interface ImportedList {
	/** The name that the player gave it, or the name of its army. */
	name: string;
	/** The army that it's for, if that's known. */
	army?: string;
	/** The ids of its detachments. */
	detachments: string[];
	units: ImportedUnit[];
	/** The names of its units that have no datasheet in the catalogue. */
	missing: string[];
}

/** A unit of a list, with the characters that the list attaches to it. */
export interface ImportedUnit {
	unit: BattleUnit;
	/** What the list has for it that couldn't be set up, which the player can do by hand. */
	problems: Problem[];
	/**
	 * What the list has for it, and then for each character attached to it, in the names of the catalogue and without what
	 * makes no difference. The same unit comes from it again.
	 */
	named: ReadUnit[];
}

export type Problem =
	/** Something that the catalogue has nothing of that name for. */
	| { type: "unknown"; name: string }
	/** A weapon or wargear that the unit can't have as many of as the list has. */
	| { type: "count"; name: string; wanted: number; count: number }
	/** More or fewer models than the datasheet allows. */
	| { type: "models"; name: string; wanted: number; count: number };

/** Names of armies as list builders write them, which the catalogue names otherwise. */
const ARMY_NAMES: Record<string, string> = {
	"adeptus astartes": "Space Marines",
	"agents of the imperium": "Imperial Agents",
	"heretic astartes": "Chaos Space Marines",
	craftworlds: "Aeldari",
	asuryani: "Aeldari",
};

/** What lists name that isn't a choice, such as "Warlord", or the detachment rule that makes a unit a character. */
const NOISE =
	/^(?:warlord|none|.*\bcharacter|this (?:datasheet|unit|model)\b.*|.*\bkeywords?)$/i;

/** How many times the weapons of a unit are set, since setting one can change another. */
const PASSES = 3;

/**
 * Looks the names of a list up in the catalogue: its army, its detachments and the datasheets of its units, and sets
 * the units up as the list has them, with their models, weapons, wargear and enhancements. Characters that the list
 * attaches to a unit join it. The full profiles say which wargear changes no fight, which lists can name without a
 * problem.
 */
export function matchList(
	list: ReadList,
	{ units, detachments }: Pick<Catalogue, "units" | "detachments">,
	details?: DetailsCatalogue,
): ImportedList {
	const [said, titled] = toAllPhrases(list);
	// Players can name a list after a detachment that it isn't in, so its name only counts if nothing else says which.
	const organised = findDetachments(said, detachments);
	const found =
		organised.length > 0 ? organised : findDetachments(titled, detachments);
	const army =
		findArmy([...said, ...titled], units) ??
		getMostCommon(found.map((detachment) => detachment.army)) ??
		guessArmy(list.units, units);
	// Of detachments with the same name, the army's.
	const listed = [...new Set(found.map(({ name }) => name))].flatMap((name) =>
		[...found]
			.filter((detachment) => detachment.name === name)
			.sort((a, b) => Number(b.army === army) - Number(a.army === army))
			.slice(0, 1),
	);
	const armyDetachments = detachments.filter(
		(detachment) => army !== undefined && detachment.army === army,
	);
	const context: Context = {
		army,
		detachments: listed,
		enhancements: getEnhancements(listed, armyDetachments),
		details,
	};

	const imported: (ImportedUnit & { read: ReadUnit; datasheet: Unit })[] = [];
	const missing: string[] = [];
	for (const read of list.units) {
		const datasheet = findDatasheet(read, units, army);
		if (datasheet) {
			imported.push({
				...buildUnit(read, datasheet, context),
				read,
				datasheet,
			});
		} else if (read.points !== 0) {
			// Lists name rules that cost nothing like units, such as "Martial Ka'tah Reference".
			missing.push(read.name);
		}
	}

	return {
		name: getListName(list, army, context.detachments),
		...(army && { army }),
		detachments: context.detachments.map(({ id }) => id),
		units: attachGroups(imported).map(({ unit, problems, named }) => ({
			unit,
			problems,
			named,
		})),
		missing,
	};
}

/** What setting up the units of a list needs to know about it. */
interface Context {
	army?: string;
	/** Those that the list names, and those of the enhancements of its units. */
	detachments: Detachment[];
	/** The enhancements that the units can have, by their names, with their detachments. */
	enhancements: ReadonlyMap<string, FoundEnhancement>;
	details?: DetailsCatalogue;
}

/** The names in what a list says about its army, apart from those in the name of the list. */
function toAllPhrases({ name, about }: ReadList): [string[], string[]] {
	// The text of a list starts with its name, which can also be the army.
	const said = name !== undefined && about[0] === name ? about.slice(1) : about;
	return [said.flatMap(toPhrases), name ? toPhrases(name) : []];
}

/**
 * The names in something that a list says about its army, as in "Imperium - Adeptus Astartes - Space Wolves" or
 * "Emissaries Imperatus, Honoured Companions, and Might of the Moritoi (3 Detachment Points)".
 */
function toPhrases(text: string): string[] {
	const plain = text.replace(/\([^)]*\)|\[[^\]]*\]/g, " ").trim();
	const parts = plain
		.split(/\s+[-–—]\s+|\s*(?:,|&|\band\b)\s*/i)
		.map((part) => part.trim())
		.filter(Boolean);
	return [text, plain, ...parts];
}

function findDetachments(
	phrases: string[],
	detachments: Detachment[],
): Detachment[] {
	const keys = new Set(phrases.map(toLooseKey));
	return detachments.filter(({ name }) => keys.has(toLooseKey(name)));
}

/** The army that a list names. Of several, such as "Space Marines" and "Space Wolves", the one with the fewest units. */
function findArmy(phrases: string[], units: Unit[]): string | undefined {
	const sizes = new Map<string, number>();
	for (const army of units.flatMap((unit) => unit.armies)) {
		sizes.set(army, (sizes.get(army) ?? 0) + 1);
	}
	const byKey = new Map<string, string>([
		...[...sizes.keys()].map((army): [string, string] => [toKey(army), army]),
		...Object.entries(ARMY_NAMES),
	]);
	const named = phrases
		.map((phrase) => byKey.get(toKey(phrase)))
		.filter((army): army is string => army !== undefined);
	return named.sort((a, b) => (sizes.get(a) ?? 0) - (sizes.get(b) ?? 0))[0];
}

/** The army that most units of a list are from, if the list doesn't say. */
function guessArmy(read: ReadUnit[], units: Unit[]): string | undefined {
	const armies = read.flatMap((unit) => findByName(unit, units)?.armies ?? []);
	return getMostCommon(armies);
}

function getMostCommon(values: string[]): string | undefined {
	const counts = new Map<string, number>();
	for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
	return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/**
 * The name of a list without the names of its army and detachments, which some list builders put in it, as in "all gas
 * no breaks - Chaos Daemons - Daemonic Incursion". One that the player named after its detachment keeps that.
 */
function getListName(
	{ name = "" }: ReadList,
	army = "",
	detachments: Detachment[],
): string {
	const organised = new Set(detachments.map(({ name }) => toLooseKey(name)));
	const parts = name
		.split(/\s+[-–—]\s+/)
		.filter(
			(part) => toKey(part) !== "" && toLooseKey(part) !== toLooseKey(army),
		);
	const own = parts.filter((part) => !organised.has(toLooseKey(part)));
	// Both the player and the list builder can have named the same one.
	const left = own.length > 0 ? own : [...new Set(parts)];
	return left.join(" - ") || army || "Imported list";
}

/**
 * Finds the datasheet of a unit: by its name, or one that only differs in plurals or filler words, or one whose name
 * the list adds its army to, as in "World Eaters Rhino" for "Chaos Rhino", or more words, as in "Marneus Calgar in
 * Armour of Antilochus". Datasheets of the army come first, and then those whose weapons the list names.
 */
function findDatasheet(
	read: ReadUnit,
	units: Unit[],
	army: string | undefined,
): Unit | undefined {
	if (!army) return findByName(read, units);
	const own = units.filter((unit) => canTake(army, unit));
	return (
		findByName(read, own, army) ??
		findBySharedWords(read, own) ??
		findByName(read, units)
	);
}

function findByName(
	read: ReadUnit,
	units: Unit[],
	army?: string,
): Unit | undefined {
	const words = toLooseWords(read.name);
	const rest = army ? stripPrefix(words, toLooseWords(army)) : undefined;
	const levels: ((unit: Unit) => boolean)[] = [
		(unit) => toKey(unit.name) === toKey(read.name),
		(unit) => toLooseKey(unit.name) === words.join(" "),
		...(rest
			? [
					(unit: Unit) => toLooseKey(unit.name) === rest.join(" "),
					(unit: Unit) => endsWith(toLooseWords(unit.name), rest),
				]
			: []),
		(unit) => {
			const own = toLooseWords(unit.name);
			return own.length > 1 && startsWith(words, own);
		},
	];
	for (const level of levels) {
		const matches = units.filter(level);
		if (matches.length > 0) return pickBest(read, matches, army);
	}
	return undefined;
}

/**
 * Finds a datasheet of the army whose name shares a word with the unit's, if the weapons that the list names tell which
 * one it is, as for "Venatari Custodians" and "Venatari with Verutum Lances".
 */
function findBySharedWords(read: ReadUnit, units: Unit[]): Unit | undefined {
	const words = new Set(
		toLooseWords(read.name).filter((word) => word.length > 3),
	);
	const scored = units
		.map((unit) => {
			const shared = toLooseWords(unit.name).filter((word) => words.has(word));
			const weapons = countNamedWeapons(read, unit);
			return { unit, weapons, score: shared.length + weapons };
		})
		.filter(({ weapons, score }) => weapons > 0 && score >= 2)
		.sort((a, b) => b.score - a.score);
	const [best, next] = scored;
	return best && best.score > (next?.score ?? 0) ? best.unit : undefined;
}

/** Of datasheets with the same name, the one of the army, and then the one with the weapons that the list names. */
function pickBest(
	read: ReadUnit,
	units: Unit[],
	army?: string,
): Unit | undefined {
	return [...units].sort(
		(a, b) =>
			Number(army !== undefined && b.armies.includes(army)) -
				Number(army !== undefined && a.armies.includes(army)) ||
			countNamedWeapons(read, b) - countNamedWeapons(read, a) ||
			toLooseWords(a.name).length - toLooseWords(b.name).length,
	)[0];
}

function countNamedWeapons(read: ReadUnit, unit: Unit): number {
	const weapons = new Set(unit.weapons.map(({ name }) => toLooseKey(name)));
	return flatten(read.items).filter(
		(item) =>
			weapons.has(toLooseKey(toBaseName(item.name))) ||
			(item.alias !== undefined && weapons.has(toLooseKey(item.alias))),
	).length;
}

function stripPrefix(words: string[], prefix: string[]): string[] | undefined {
	return prefix.length > 0 &&
		words.length > prefix.length &&
		startsWith(words, prefix)
		? words.slice(prefix.length)
		: undefined;
}

function startsWith(words: string[], start: string[]): boolean {
	return start.every((word, index) => words[index] === word);
}

function endsWith(words: string[], end: string[]): boolean {
	const offset = words.length - end.length;
	return (
		offset >= 0 && end.every((word, index) => words[offset + index] === word)
	);
}

function flatten(items: ReadItem[]): ReadItem[] {
	return items.flatMap((item) => [item, ...flatten(item.items ?? [])]);
}

/** What the names of a list are for a unit, with how many of each it has. */
interface Sorted {
	/** By the names of the models of the datasheet. */
	models: Map<string, number>;
	/** Models that don't go by a name of the datasheet. */
	otherModels: number;
	/** By the names of the weapons of the datasheet. */
	weapons: Map<string, number>;
	/** By the names of the wargear of the datasheet. */
	wargear: Map<string, number>;
	enhancements: string[];
	unknown: string[];
}

/** Sets a unit up as a list has it. */
function buildUnit(
	read: ReadUnit,
	datasheet: Unit,
	context: Context,
): ImportedUnit {
	const { army, enhancements } = context;
	let unit = createUnit(
		datasheet,
		army && canTake(army, datasheet) ? army : datasheet.faction,
	);
	const sorted: Sorted = {
		models: new Map(),
		otherModels: 0,
		weapons: new Map(),
		wargear: new Map(),
		enhancements: [],
		unknown: [],
	};
	sortItems(
		read.items,
		datasheet,
		enhancements,
		getGear(datasheet, context),
		sorted,
		false,
	);
	const problems: ImportedUnit["problems"] = sorted.unknown.map((name) => ({
		type: "unknown",
		name,
	}));

	const size = getSize(read, sorted);
	unit = setModels(unit, datasheet, size, sorted, problems);
	unit = setWeapons(unit, sorted, problems);
	for (const [name, wanted] of sorted.wargear) {
		const wargear = unit.wargear?.find((item) => item.name === name);
		if (!wargear) continue;
		unit = setWargearCount(unit, wargear, wanted);
		const fresh = unit.wargear?.find(({ id }) => id === wargear.id);
		const count = fresh ? getWargearCount(unit, fresh) : 0;
		if (count !== wanted) problems.push({ type: "count", name, wanted, count });
	}

	const names = [
		...(read.enhancement ? [read.enhancement] : []),
		...sorted.enhancements,
		...(read.abilities ?? []),
	];
	let enhancementName: string | undefined;
	for (const name of names) {
		const found = enhancements.get(toLooseKey(name));
		if (!found) continue;
		const { enhancement, detachment } = found;
		if (!context.detachments.includes(detachment))
			context.detachments.push(detachment);
		const option = getEnhancementOptions(unit, context.detachments).find(
			(other) =>
				other.enhancement.id === enhancement.id &&
				other.detachment.id === detachment.id,
		);
		if (option) {
			unit = setEnhancement(unit, option);
			enhancementName = enhancement.name;
		}
		break;
	}
	const named: ReadUnit = {
		name: datasheet.name,
		...(size && { size }),
		items: [
			...toItems(size ? getNamedModels(datasheet, size, sorted) : []),
			...toItems(sorted.weapons),
			...toItems(sorted.wargear),
			...sorted.unknown.map((name) => ({ name, count: 1 })),
		],
		...(enhancementName && { enhancement: enhancementName }),
	};
	return { unit, problems, named: [named] };
}

function toItems(counts: Iterable<[string, number]>): ReadItem[] {
	return [...counts].map(([name, count]) => ({ name, count }));
}

interface FoundEnhancement {
	enhancement: Enhancement;
	detachment: Detachment;
}

/**
 * The enhancements that units of a list can have, by their names: those of its detachments, and else those of its
 * army, where only one detachment has one of that name. Those tell which detachments a list has if it doesn't say.
 */
function getEnhancements(
	detachments: Detachment[],
	armyDetachments: Detachment[],
): Map<string, FoundEnhancement> {
	const found = new Map<string, FoundEnhancement>();
	const shared = new Set<string>();
	for (const detachment of armyDetachments) {
		for (const enhancement of detachment.enhancements) {
			const key = toLooseKey(enhancement.name);
			if (found.has(key)) shared.add(key);
			found.set(key, { enhancement, detachment });
		}
	}
	for (const key of shared) found.delete(key);
	for (const detachment of detachments) {
		for (const enhancement of detachment.enhancements) {
			found.set(toLooseKey(enhancement.name), { enhancement, detachment });
		}
	}
	return found;
}

/** Wargear of a datasheet that changes no fight, which lists name all the same, such as a vexilla. */
function getGear(datasheet: Unit, { details }: Context): Set<string> {
	const abilities = details?.units[datasheet.id]?.abilities ?? [];
	return new Set(
		abilities
			.filter(({ kind }) => kind === "wargear")
			.map(({ name }) => toLooseKey(name)),
	);
}

/**
 * Sorts out what the names of a list are for a unit: its models, the weapons and wargear of its datasheet, an
 * enhancement, wargear that changes no fight, or what's left unknown. Names that list builders split at a comma are
 * joined again, and those that join two with "and" are split, as in "Godhammer lascannon and Twin Heavy Bolter".
 */
function sortItems(
	items: ReadItem[],
	datasheet: Unit,
	enhancements: ReadonlyMap<string, unknown>,
	gear: ReadonlySet<string>,
	sorted: Sorted,
	isInModel: boolean,
) {
	const weapons = new Map<string, string>();
	for (const { name } of datasheet.weapons) weapons.set(toLooseKey(name), name);
	const ownWords = new Set(
		[datasheet.name, ...datasheet.keywords, ...datasheet.armies].flatMap(
			toLooseWords,
		),
	);
	const wargear = new Map<string, string>();
	for (const { name } of datasheet.wargear ?? [])
		wargear.set(toLooseKey(name), name);
	const isKnown = (name: string) => {
		const key = toLooseKey(toBaseName(name));
		return weapons.has(key) || wargear.has(key) || enhancements.has(key);
	};
	const add = (map: Map<string, number>, name: string, count: number) =>
		map.set(name, (map.get(name) ?? 0) + count);

	for (const item of joinSplitNames(items, isKnown)) {
		const names = [toBaseName(item.name), ...(item.alias ? [item.alias] : [])];
		const keys = names.map(toLooseKey);
		const find = (map: Map<string, string>) =>
			keys.map((key) => map.get(key)).find((name) => name !== undefined);
		const hasItems = (item.items?.length ?? 0) > 0;
		const ownWargear = find(wargear);
		const ownWeapon = find(weapons);
		// The cannon of a Skull Cannon has the name of its model, which would have something under it.
		const isModel = !isInModel && (hasItems || !(ownWargear ?? ownWeapon));
		const model = isModel
			? findModel(datasheet, item.name, hasItems)
			: undefined;
		const weapon = ownWeapon ?? findPrefixed(names, datasheet, ownWords);

		if (model) add(sorted.models, model, item.count);
		else if (ownWargear) add(sorted.wargear, ownWargear, item.count);
		else if (weapon) add(sorted.weapons, weapon, item.count);
		else if (keys.some((key) => enhancements.has(key)))
			sorted.enhancements.push(item.name);
		else if (
			keys.some((key) => gear.has(key)) ||
			NOISE.test(item.name.trim())
		) {
			// It changes nothing in a fight.
		} else if (hasItems && !isInModel) sorted.otherModels += item.count;
		else {
			const parts = item.name.split(/\s+(?:and|&)\s+/i);
			if (parts.length > 1 && parts.every(isKnown)) {
				sortItems(
					parts.map((name) => ({ name, count: item.count })),
					datasheet,
					enhancements,
					gear,
					sorted,
					true,
				);
			} else sorted.unknown.push(item.name);
		}
		if (item.items) {
			sortItems(item.items, datasheet, enhancements, gear, sorted, true);
		}
	}
}

/**
 * The weapon of a datasheet that a list names with words of the unit's own in front, as in "Witchseeker flamer" for a
 * flamer of a Witchseeker Squad, or "Astartes chainsword" for an ADEPTUS ASTARTES unit's chainsword, if only one fits.
 */
function findPrefixed(
	names: string[],
	datasheet: Unit,
	ownWords: ReadonlySet<string>,
): string | undefined {
	const fits = new Set(
		datasheet.weapons
			.filter(({ name }) => {
				const words = toLooseWords(name);
				return names.some((listed) => {
					const listedWords = toLooseWords(listed);
					const extra = listedWords.slice(0, listedWords.length - words.length);
					return (
						extra.length > 0 &&
						endsWith(listedWords, words) &&
						extra.every((word) => ownWords.has(word))
					);
				});
			})
			.map(({ name }) => name),
	);
	return fits.size === 1 ? [...fits][0] : undefined;
}

/** Joins names that a list split at their commas, such as "Bone cleaver, lash whip and rending claws". */
function joinSplitNames(
	items: ReadItem[],
	isKnown: (name: string) => boolean,
): ReadItem[] {
	const joined: ReadItem[] = [];
	for (let index = 0; index < items.length; index++) {
		const item = items[index];
		if (!item) continue;
		let end = index;
		if (!isKnown(item.name)) {
			for (let last = items.length - 1; last > index; last--) {
				const pieces = items.slice(index, last + 1);
				const name = pieces.map((piece) => piece.name).join(", ");
				if (
					pieces.every((piece) => piece.count === item.count) &&
					isKnown(name)
				) {
					joined.push({ name, count: item.count });
					end = last;
					break;
				}
			}
		}
		if (end === index) joined.push(item);
		index = end;
	}
	return joined;
}

/**
 * The model of a datasheet that a name is for: one of the same name, or with the most of the same last words, as for
 * "World Eaters Terminator Champion" and "Terminator Champion", if the name has weapons under it.
 */
function findModel(
	datasheet: Unit,
	name: string,
	hasItems: boolean,
): string | undefined {
	const key = toLooseKey(name.replace(/\([^)]*\)/g, ""));
	const same = datasheet.models.find((model) => toLooseKey(model.name) === key);
	if (same) return same.name;
	if (!hasItems) return undefined;
	if (datasheet.models.length === 1) return datasheet.models[0]?.name;

	const scored = datasheet.models
		.map((model) => ({ model, score: countSameEnding(name, model.name) }))
		.filter(({ score }) => score > 0)
		.sort((a, b) => b.score - a.score);
	const [best, next] = scored;
	return best && best.score > (next?.score ?? 0) ? best.model.name : undefined;
}

/** How many models a list has for a unit, or undefined if it doesn't say. */
function getSize({ size }: ReadUnit, sorted: Sorted): number | undefined {
	const named = [...sorted.models.values()].reduce(
		(sum, count) => sum + count,
		0,
	);
	return size || named + sorted.otherModels || undefined;
}

/**
 * How many of each model a unit of a size has, by their names. The models that a datasheet always has one of, such as
 * sergeants, keep theirs unless the list names them, and the others take the rest.
 * @param named The models that the list names.
 * @returns Also how many models are left over, or missing if that's below 0.
 */
function countModels(
	datasheet: Unit,
	size: number,
	named: ReadonlyMap<string, number>,
): { counts: Map<string, number>; left: number } {
	const counts = new Map(
		datasheet.models.map((model) => [
			model.name,
			Math.min(named.get(model.name) ?? model.count, model.maxCount),
		]),
	);
	const isFixed = (name: string) => {
		const model = datasheet.models.find((other) => other.name === name);
		return model !== undefined && model.count === model.maxCount;
	};
	const others = datasheet.models
		.filter(({ name }) => !isFixed(name) || datasheet.models.length === 1)
		.sort(
			(a, b) =>
				Number(named.has(a.name)) - Number(named.has(b.name)) ||
				b.maxCount - a.maxCount,
		);
	let left = size - [...counts.values()].reduce((sum, count) => sum + count, 0);
	for (const model of others) {
		if (left === 0) break;
		const count = counts.get(model.name) ?? 0;
		const changed = Math.max(0, Math.min(model.maxCount, count + left));
		counts.set(model.name, changed);
		left -= changed - count;
	}
	return { counts, left };
}

/** The models that a list names, or none if its size alone says how many of each there are. */
function getNamedModels(
	datasheet: Unit,
	size: number,
	{ models }: Sorted,
): Iterable<[string, number]> {
	const { counts } = countModels(datasheet, size, models);
	const plain = countModels(datasheet, size, new Map()).counts;
	const isPlain = [...counts].every(
		([name, count]) => plain.get(name) === count,
	);
	return isPlain ? [] : models;
}

/** Gives a unit as many models as the list has, if it says how many. */
function setModels(
	unit: BattleUnit,
	datasheet: Unit,
	size: number | undefined,
	sorted: Sorted,
	problems: Problem[],
): BattleUnit {
	if (size === undefined) return unit;

	const { counts, left } = countModels(datasheet, size, sorted.models);
	if (left !== 0) {
		problems.push({
			type: "models",
			name: datasheet.name,
			wanted: size,
			count: size - left,
		});
	}

	return unit.models.reduce((changed, model) => {
		const count = counts.get(model.name);
		const fresh = changed.models.find(({ id }) => id === model.id);
		return count === undefined || !fresh || model.partId !== datasheet.id
			? changed
			: setModelCount(changed, fresh, count);
	}, unit);
}

/**
 * Gives a unit as many of each weapon as the list has, and none of those that it doesn't name. The models first give
 * up what they have too many of, to make room for the others. Pistols that models carry next to better weapons stay
 * as they are, as long as they carry as many as the list has. Weapons that come with wargear, such as gun drones, go
 * with the wargear.
 */
function setWeapons(
	unit: BattleUnit,
	sorted: Sorted,
	problems: Problem[],
): BattleUnit {
	if (sorted.weapons.size === 0) return unit;
	// A name that wasn't found can be one of the weapons that the list seems not to name.
	const isComplete = sorted.unknown.length === 0;
	const getWanted = (weapon: BattleWeapon) =>
		sorted.weapons.get(weapon.name) ?? (isComplete ? 0 : undefined);
	const isListed = (weapon: BattleWeapon) =>
		!weapon.custom &&
		weapon.wargear === undefined &&
		getWanted(weapon) !== undefined;
	const isSettled = (current: BattleUnit, weapon: BattleWeapon) => {
		const count = getWeaponCount(current, weapon);
		const wanted = getWanted(weapon) ?? count;
		const carried = countCarried(current, weapon);
		return (
			count === wanted ||
			(carried !== undefined && count <= wanted && wanted <= carried)
		);
	};

	let current = unit;
	for (let pass = 0; pass < PASSES; pass++) {
		for (const isFewer of [true, false]) {
			for (const { id } of current.weapons) {
				const weapon = current.weapons.find((other) => other.id === id);
				if (!weapon || !isListed(weapon) || isSettled(current, weapon))
					continue;
				const wanted = getWanted(weapon) ?? 0;
				const isTooMany = getWeaponCount(current, weapon) > wanted;
				if (isTooMany === isFewer) {
					current = setWeaponCount(current, weapon, wanted);
				}
			}
		}
	}

	for (const [name, wanted] of sorted.weapons) {
		const weapons = current.weapons.filter(
			(weapon) => weapon.name === name && isListed(weapon),
		);
		const unsettled = weapons.find((weapon) => !isSettled(current, weapon));
		if (unsettled) {
			const count = getWeaponCount(current, unsettled);
			problems.push({ type: "count", name, wanted, count });
		}
	}
	return current;
}

/**
 * How many of a weapon the models carry, if that's more than they use, as for pistols next to better weapons, which
 * they only use while they're engaged.
 */
function countCarried(
	unit: BattleUnit,
	{ carriedBy }: BattleWeapon,
): number | undefined {
	if (!carriedBy) return undefined;
	const count = unit.models.reduce(
		(sum, model) => sum + model.count * (carriedBy[model.id] ?? 0),
		0,
	);
	return Math.round(count);
}

/**
 * Attaches the characters of a list to the units that they lead, where the list says so. Of a group, the unit is the
 * one that the others can lead, and each attached unit takes the place of the first of its group.
 */
function attachGroups<
	Imported extends ImportedUnit & { read: ReadUnit; datasheet: Unit },
>(imported: Imported[]): ImportedUnit[] {
	const done = new Set<Imported>();
	const units: ImportedUnit[] = [];
	for (const entry of imported) {
		if (done.has(entry)) continue;
		const { group } = entry.read;
		const members =
			group === undefined
				? [entry]
				: imported.filter((other) => other.read.group === group);
		const bodyguard = members.find((member) =>
			members.some((other) =>
				other.datasheet.leads.includes(member.datasheet.id),
			),
		);
		if (bodyguard) {
			const leaders = members.filter(
				(member) =>
					member !== bodyguard &&
					member.datasheet.leads.includes(bodyguard.datasheet.id),
			);
			units.push(
				leaders.reduce<ImportedUnit>(
					(combined, leader) => ({
						unit: combineUnits(combined.unit, leader.unit),
						problems: [...combined.problems, ...leader.problems],
						named: [...combined.named, ...leader.named],
					}),
					bodyguard,
				),
			);
			for (const member of [bodyguard, ...leaders]) done.add(member);
		}
		// Those that can't join the unit stay on their own.
		for (const member of members.filter((other) => !done.has(other))) {
			units.push(member);
			done.add(member);
		}
	}
	return units;
}
