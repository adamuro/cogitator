import type { ReadItem, ReadList, ReadUnit } from "./types";

/**
 * A list that the player imported, as it was read. Its names are looked up in the catalogue each time it opens, so that
 * it gets the latest datasheets, and the browser only keeps a little.
 */
export interface StoredList {
	id: string;
	/** When it was imported, as an ISO date. */
	importedAt: string;
	/** What the app calls it, as matching it named it when it was imported. */
	name: string;
	/** The army that it's for, if that's known. */
	army?: string;
	/** How many units it has, attached characters counted with their units. */
	size: number;
	list: ReadList;
}

/** The most lists that the browser keeps. Importing another one forgets the one imported longest ago. */
export const MAX_LISTS = 20;

/** Puts a list first. One that's the same as it, imported again, moves there instead of being kept twice. */
export function addList(lists: StoredList[], added: StoredList): StoredList[] {
	const same = JSON.stringify(added.list);
	return [
		added,
		...lists.filter(({ list }) => JSON.stringify(list) !== same),
	].slice(0, MAX_LISTS);
}

/** Puts a list back where it was, as when the player takes back deleting it. */
export function restoreList(
	lists: StoredList[],
	restored: StoredList,
	index: number,
): StoredList[] {
	const others = lists.filter(({ id }) => id !== restored.id);
	return [...others.slice(0, index), restored, ...others.slice(index)].slice(
		0,
		MAX_LISTS,
	);
}

/** The lists that the browser kept, without anything that isn't one, which an earlier version could have left there. */
export function parseStoredLists(value: unknown): StoredList[] {
	if (!Array.isArray(value)) return [];
	return value.filter(isStoredList).slice(0, MAX_LISTS);
}

type Json = Record<string, unknown>;

function isStoredList(value: unknown): value is StoredList {
	return (
		isObject(value) &&
		typeof value.id === "string" &&
		typeof value.importedAt === "string" &&
		typeof value.name === "string" &&
		isOptional(value.army, isString) &&
		typeof value.size === "number" &&
		isReadList(value.list)
	);
}

function isReadList(value: unknown): value is ReadList {
	return (
		isObject(value) &&
		isOptional(value.name, isString) &&
		isArrayOf(value.about, isString) &&
		isArrayOf(value.units, isReadUnit)
	);
}

function isReadUnit(value: unknown): value is ReadUnit {
	return (
		isObject(value) &&
		typeof value.name === "string" &&
		isOptional(value.points, isNumber) &&
		isOptional(value.size, isNumber) &&
		isArrayOf(value.items, isReadItem) &&
		isOptional(value.enhancement, isString) &&
		isOptional(value.abilities, (abilities) =>
			isArrayOf(abilities, isString),
		) &&
		isOptional(value.group, isNumber)
	);
}

function isReadItem(value: unknown): value is ReadItem {
	return (
		isObject(value) &&
		typeof value.name === "string" &&
		typeof value.count === "number" &&
		isOptional(value.items, (items) => isArrayOf(items, isReadItem)) &&
		isOptional(value.alias, isString)
	);
}

function isObject(value: unknown): value is Json {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isString(value: unknown): value is string {
	return typeof value === "string";
}

function isNumber(value: unknown): value is number {
	return typeof value === "number" && Number.isFinite(value);
}

function isOptional(
	value: unknown,
	check: (value: unknown) => boolean,
): boolean {
	return value === undefined || check(value);
}

function isArrayOf(
	value: unknown,
	check: (value: unknown) => boolean,
): boolean {
	return Array.isArray(value) && value.every(check);
}
