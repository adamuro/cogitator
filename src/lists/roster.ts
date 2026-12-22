import { toBaseName, toKey } from "./names";
import type { ReadItem, ReadList, ReadUnit } from "./types";
import { getChildren, parseXml, type XmlElement } from "./xml";

/** A roster of BattleScribe or New Recruit, read the same way from XML and from JSON. */
interface Roster {
	name?: string;
	forces: Force[];
}

/** A part of an army, from one book, which can have parts of its own, such as allies. */
interface Force {
	/** The book that it's from, such as "Imperium - Adeptus Astartes - Space Wolves". */
	catalogue?: string;
	selections: Selection[];
	forces: Force[];
}

/** Something that a roster has: a unit, models, a choice for them, or a setting of the army. */
interface Selection {
	name: string;
	/** "unit", "model" or "upgrade". */
	type?: string;
	/** How many there are in all, also when they're in a selection of several models. */
	number: number;
	/** The group of choices that it's from, such as "Enhancements". */
	group?: string;
	selections: Selection[];
	/** The names of the profiles of weapons that it has itself. */
	weapons: string[];
	/** What it costs itself, without what's in it. */
	points: number;
}

/** Reads a roster file of BattleScribe or New Recruit, a .ros file or what's in a .rosz file. */
export function readRosterXml(text: string): ReadList {
	const document = parseXml(text);
	if (document.name !== "roster") throw new Error("The file isn't a roster.");

	return readRoster({
		...(document.attributes.name && { name: document.attributes.name }),
		forces: getChildren(document, "forces", "force").map(toForce),
	});
}

/** Whether JSON is a roster, as New Recruit exports it, with the same parts as a roster file. */
export function isRosterJson(value: unknown): boolean {
	const roster = getRosterJson(value);
	return roster !== undefined && Array.isArray(roster.forces);
}

/** Reads a roster that New Recruit exported as JSON. */
export function readRosterJson(value: unknown): ReadList {
	const roster = getRosterJson(value);
	if (!roster) throw new Error("The file isn't a roster.");

	return readRoster({
		...(typeof roster.name === "string" && { name: roster.name }),
		forces: toArray(roster.forces).map(toJsonForce),
	});
}

function readRoster({ name, forces }: Roster): ReadList {
	const list: ReadList = { ...(name && { name }), about: [], units: [] };
	const readForce = (force: Force) => {
		if (force.catalogue) list.about.push(force.catalogue);
		for (const selection of force.selections) {
			if (hasModels(selection)) list.units.push(readUnit(selection));
			// The settings of the army, such as its detachment.
			else list.about.push(...getLeaves(selection).map((leaf) => leaf.name));
		}
		force.forces.forEach(readForce);
	};
	forces.forEach(readForce);
	return list;
}

function readUnit(selection: Selection): ReadUnit {
	const unit: ReadUnit = {
		name: selection.name,
		points: sumPoints(selection),
		items: [],
	};
	const models = getModels(selection);
	if (models.length > 0) {
		unit.size = models.reduce((sum, model) => sum + model.number, 0);
	}

	const collect = (from: Selection, into: ReadItem[]) => {
		into.push(...readOwnWeapons(from));
		for (const child of from.selections) {
			if (/enhancement/i.test(child.group ?? "")) unit.enhancement = child.name;
			else if (child.type === "model") {
				const items: ReadItem[] = [];
				collect(child, items);
				unit.items.push({ name: child.name, count: child.number, items });
			} else if (child.selections.length > 0) collect(child, into);
			else if (!/^none$/i.test(child.name)) into.push(toItem(child));
		}
	};
	collect(selection, unit.items);
	return unit;
}

/** A choice without others in it, such as a weapon, by its name and the name of its profile if that differs. */
function toItem({ name, number, weapons }: Selection): ReadItem {
	const [profile] = weapons;
	const alias = profile && toBaseName(profile);
	return {
		name,
		count: number,
		...(alias && toKey(alias) !== toKey(name) && { alias }),
	};
}

/** Weapons whose profiles a unit or its models have without a choice for them, once for each model. */
function readOwnWeapons({
	type,
	number,
	weapons,
	selections,
}: Selection): ReadItem[] {
	if (type !== "model" && type !== "unit") return [];
	const chosen = new Set(selections.map(({ name }) => toKey(name)));
	const names = new Set(weapons.map(toBaseName));
	return [...names]
		.filter((name) => !chosen.has(toKey(name)))
		.map((name) => ({ name, count: number }));
}

function hasModels(selection: Selection): boolean {
	return (
		selection.type === "unit" ||
		selection.type === "model" ||
		selection.selections.some(hasModels)
	);
}

function getModels(selection: Selection): Selection[] {
	if (selection.type === "model") return [selection];
	return selection.selections.flatMap(getModels);
}

function getLeaves(selection: Selection): Selection[] {
	return selection.selections.length > 0
		? selection.selections.flatMap(getLeaves)
		: [selection];
}

function sumPoints(selection: Selection): number {
	return selection.selections.reduce(
		(sum, child) => sum + sumPoints(child),
		selection.points,
	);
}

function toForce(element: XmlElement): Force {
	return {
		...(element.attributes.catalogueName && {
			catalogue: element.attributes.catalogueName,
		}),
		selections: getChildren(element, "selections", "selection").map(
			toSelection,
		),
		forces: getChildren(element, "forces", "force").map(toForce),
	};
}

function toSelection(element: XmlElement): Selection {
	const { name = "", type, number, group } = element.attributes;
	return {
		name,
		...(type && { type }),
		number: Number(number) || 1,
		...(group && { group }),
		selections: getChildren(element, "selections", "selection").map(
			toSelection,
		),
		weapons: getChildren(element, "profiles", "profile")
			.filter(({ attributes }) => /weapon/i.test(attributes.typeName ?? ""))
			.map(({ attributes }) => attributes.name ?? ""),
		points: getChildren(element, "costs", "cost")
			.filter(({ attributes }) => attributes.name === "pts")
			.reduce(
				(sum, { attributes }) => sum + (Number(attributes.value) || 0),
				0,
			),
	};
}

type Json = Record<string, unknown>;

function getRosterJson(value: unknown): Json | undefined {
	if (!isObject(value)) return undefined;
	return isObject(value.roster) ? value.roster : value;
}

function toJsonForce(value: unknown): Force {
	const force = isObject(value) ? value : {};
	return {
		...(typeof force.catalogueName === "string" && {
			catalogue: force.catalogueName,
		}),
		selections: toArray(force.selections).map(toJsonSelection),
		forces: toArray(force.forces).map(toJsonForce),
	};
}

function toJsonSelection(value: unknown): Selection {
	const selection = isObject(value) ? value : {};
	const text = (key: string) =>
		typeof selection[key] === "string" ? selection[key] : undefined;
	const type = text("type");
	const group = text("group");
	return {
		name: text("name") ?? "",
		...(type && { type }),
		number: Number(selection.number) || 1,
		...(group && { group }),
		selections: toArray(selection.selections).map(toJsonSelection),
		weapons: toArray(selection.profiles)
			.filter(isObject)
			.filter(({ typeName }) => /weapon/i.test(String(typeName ?? "")))
			.map(({ name }) => String(name ?? "")),
		points: toArray(selection.costs)
			.filter(isObject)
			.filter(({ name }) => name === "pts")
			.reduce((sum: number, { value }) => sum + (Number(value) || 0), 0),
	};
}

function isObject(value: unknown): value is Json {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toArray(value: unknown): unknown[] {
	return Array.isArray(value) ? value : [];
}
