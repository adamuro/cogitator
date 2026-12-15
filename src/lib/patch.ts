/** A value that can be written as JSON. */
export type Json = null | boolean | number | string | Json[] | JsonObject;
type JsonObject = { [key: string]: Json };

/** The changes to an object or a list of items are an object, with these keys besides their own. */
const REMOVED = "-";
const ADDED = "+";
const ORDER = "@";

/**
 * Returns the changes that turn one value into another, or nothing if they're the same. They stay small
 * when the values are alike: objects only list the keys that changed, and lists of items only the items
 * that changed. Other values are replaced, and objects and lists that replace something are wrapped in a
 * list of their own, so that they can't be taken for changes.
 */
export function diff(base: Json | undefined, value: Json): Json | undefined {
	if (isEqual(base, value)) return undefined;
	if (isItemList(base) && isItemList(value)) return diffItems(base, value);
	if (isObject(base) && isObject(value)) return diffObject(base, value);
	return isObject(value) || Array.isArray(value) ? [value] : value;
}

/**
 * Applies changes from diff() to the value that they were found against, or to a newer version of it,
 * which can have other keys and items. Changes to objects and items that it no longer has are left out,
 * because only the changed part of them is known.
 */
export function patch(base: Json | undefined, change: Json): Json {
	if (Array.isArray(change)) return change[0] ?? null;
	if (!isObject(change)) return change;
	if (isItemList(base)) return patchItems(base, change);
	return patchObject(isObject(base) ? base : {}, change);
}

function diffObject(base: JsonObject, value: JsonObject): JsonObject {
	const change: JsonObject = {};
	for (const [key, item] of Object.entries(value)) {
		const itemChange = diff(base[key], item);
		if (itemChange !== undefined) change[key] = itemChange;
	}
	const removed = Object.keys(base).filter((key) => !Object.hasOwn(value, key));
	if (removed.length > 0) change[REMOVED] = removed;
	return change;
}

function patchObject(base: JsonObject, change: JsonObject): JsonObject {
	const result = { ...base };
	for (const [key, itemChange] of Object.entries(change)) {
		const isGone = base[key] === undefined && isObject(itemChange);
		if (key !== REMOVED && !isGone) result[key] = patch(base[key], itemChange);
	}
	for (const key of getStrings(change[REMOVED])) delete result[key];
	return result;
}

/** An object in a list, such as a model or a weapon. */
type Item = JsonObject & { id: string };

/**
 * Tells items apart by their ids, together with their names if they have them. A newer version can put
 * another item in the place of an old one, under the same id, and the changes to the old one don't fit it.
 */
function getKey(item: Item): string {
	return typeof item.name === "string" ? `${item.id}|${item.name}` : item.id;
}

function diffItems(base: Item[], value: Item[]): JsonObject {
	const byKey = new Map(base.map((item) => [getKey(item), item]));
	const keys = value.map(getKey);
	const change: JsonObject = {};
	const added: Item[] = [];
	for (const item of value) {
		const old = byKey.get(getKey(item));
		const itemChange = old && diff(old, item);
		if (!old) added.push(item);
		else if (itemChange !== undefined) change[getKey(item)] = itemChange;
	}
	const kept = base.map(getKey).filter((key) => keys.includes(key));
	const removed = base.map(getKey).filter((key) => !keys.includes(key));
	if (added.length > 0) change[ADDED] = added;
	if (removed.length > 0) change[REMOVED] = removed;
	// The order is only needed if it isn't that of the old items, followed by the new ones.
	if (!isEqual([...kept, ...added.map(getKey)], keys)) change[ORDER] = keys;
	return change;
}

function patchItems(base: Item[], change: JsonObject): Json[] {
	const added = Array.isArray(change[ADDED])
		? change[ADDED].filter(isItem)
		: [];
	const replaced = new Set([
		...getStrings(change[REMOVED]),
		...added.map(getKey),
	]);
	const moved = findMoved(base.map(getKey), Object.keys(change));
	const items: Item[] = [
		...base
			.filter((item) => !replaced.has(getKey(item)))
			.map((item) => {
				const key = getKey(item);
				const itemChange = change[moved.get(key) ?? key];
				return itemChange === undefined
					? item
					: (patch(item, itemChange) as Item);
			}),
		...added,
	];

	const order = getStrings(change[ORDER]);
	if (order.length === 0) return items;
	// Items that the changes don't know, such as new ones of a newer version, go last.
	const getPlace = (item: Item) => {
		const place = order.indexOf(getKey(item));
		return place === -1 ? order.length : place;
	};
	return items.sort((a, b) => getPlace(a) - getPlace(b));
}

/**
 * Ids can end with the place of an item in its list, which is another one once a newer version has new
 * items before it. Returns the old keys of the items that moved, if there's no doubt about which they are.
 */
function findMoved(keys: string[], oldKeys: string[]): Map<string, string> {
	const getName = (key: string) => key.replace(/\d+(?=\|)/, "");
	const lost = oldKeys.filter((key) => !keys.includes(key));
	const moved = new Map<string, string>();
	for (const oldKey of lost) {
		const isSame = (key: string) => getName(key) === getName(oldKey);
		const [key, ...others] = keys.filter(isSame);
		const isOnly = others.length === 0 && lost.filter(isSame).length === 1;
		if (key && isOnly) moved.set(key, oldKey);
	}
	return moved;
}

function getStrings(value: Json | undefined): string[] {
	return Array.isArray(value)
		? value.filter((item): item is string => typeof item === "string")
		: [];
}

function isObject(value: Json | undefined): value is JsonObject {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isItem(value: Json): value is Item {
	return isObject(value) && typeof value.id === "string";
}

/** Whether a value is a list of items that can be told apart. */
function isItemList(value: Json | undefined): value is Item[] {
	return (
		Array.isArray(value) &&
		value.every(isItem) &&
		new Set(value.map(getKey)).size === value.length
	);
}

/** Whether two values are the same as JSON, whatever the order of their keys. */
export function isEqual(a: Json | undefined, b: Json | undefined): boolean {
	if (a === b) return true;
	if (Array.isArray(a) && Array.isArray(b)) {
		return (
			a.length === b.length && a.every((item, index) => isEqual(item, b[index]))
		);
	}
	if (isObject(a) && isObject(b)) {
		const keys = Object.keys(a);
		return (
			keys.length === Object.keys(b).length &&
			keys.every((key) => Object.hasOwn(b, key) && isEqual(a[key], b[key]))
		);
	}
	return false;
}
