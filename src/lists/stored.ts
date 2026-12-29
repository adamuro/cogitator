import { isEqual, type Json } from "@/lib/patch";
import type { ReadItem, ReadList, ReadUnit } from "./types";

/**
 * A list that the player imported, as it was read. Its names are looked up in the catalogue each time it opens, so that
 * it gets the latest datasheets, and the browser and the account only keep a little.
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

/**
 * The most lists that a player keeps, in the browser or in their account. Importing another one forgets the one
 * imported longest ago.
 */
export const MAX_LISTS = 20;

/** What the ids of lists can be: those that the app gives them, and those that it could give them later. */
export const LIST_ID = /^[\w-]{1,64}$/;

/** The longest name that the player can give a list. Those that come with lists can be longer. */
export const MAX_LIST_NAME_LENGTH = 200;

/**
 * Puts lists among the others, newest first, such as one that the player imported, or deleted and took back, or those
 * that their account takes over from the browser. One that's there already stays as it is. One that's the same as
 * another, such as a list imported again, is kept once, as the one imported last, and only the newest MAX_LISTS stay.
 */
export function mergeLists(
	lists: StoredList[],
	added: StoredList[],
): StoredList[] {
	const ids = new Set(lists.map(({ id }) => id));
	const newest = [...added.filter(({ id }) => !ids.has(id)), ...lists].sort(
		(a, b) => getTime(b) - getTime(a),
	);
	const kept: StoredList[] = [];
	for (const list of newest) {
		if (kept.length === MAX_LISTS) break;
		const isKept = kept.some(
			(other) => other.id === list.id || isSameList(other.list, list.list),
		);
		if (!isKept) kept.push(list);
	}
	return kept;
}

/**
 * Gives a list the name that the player typed, without the spaces around it. A name with nothing in it leaves the list
 * as it was, and so does one that it has already: the same lists come back then.
 */
export function renameList(
	lists: StoredList[],
	id: string,
	name: string,
): StoredList[] {
	const renamed = toListName(name);
	const list = lists.find((other) => other.id === id);
	if (!renamed || !list || list.name === renamed) return lists;
	return lists.map((other) =>
		other === list ? { ...list, name: renamed } : other,
	);
}

/** A name that the account takes: without spaces around it, and no longer than it allows. */
export function toListName(name: string): string {
	return name.trim().slice(0, MAX_LIST_NAME_LENGTH).trim();
}

/** Whether two lists were read the same, whatever the order of their keys, which the account can change. */
function isSameList(a: ReadList, b: ReadList): boolean {
	return isEqual(a as unknown as Json, b as unknown as Json);
}

function getTime({ importedAt }: StoredList): number {
	return Date.parse(importedAt) || 0;
}

/** The lists that the browser kept, without anything that isn't one, which an earlier version could have left there. */
export function parseStoredLists(value: unknown): StoredList[] {
	if (!Array.isArray(value)) return [];
	return value.filter(isStoredList).slice(0, MAX_LISTS);
}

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

function isObject(value: unknown): value is Record<string, unknown> {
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
