import { toBaseName, toKey } from "./names";
import type { ReadItem, ReadList, ReadUnit } from "./types";

/** A code of Yellowscribe, which keeps a list for ten minutes, as in "1a2b3c4d". */
const CODE = /^[\da-f]{8}$/i;

/** Where Yellowscribe gives the list that it keeps under a code, which only a server can ask it for. */
export const YELLOWSCRIBE_URL = "https://yellowscribe.link/get_army_by_id";

/** Whether text is a code of Yellowscribe. */
export function isYellowscribeCode(text: string): boolean {
	return CODE.test(text.trim());
}

type Json = Record<string, unknown>;

/** Whether JSON is a list that Yellowscribe keeps under a code. */
export function isYellowscribeArmy(value: unknown): boolean {
	return isObject(value) && isObject(value.armyData);
}

/**
 * Reads a list that Yellowscribe keeps under a code. It names the units, their models and how many weapons each of
 * those has, and the abilities of the units, which their enhancements are among. It doesn't name detachments.
 */
export function readYellowscribe(value: unknown): ReadList {
	if (!isObject(value) || !isObject(value.armyData)) {
		throw new Error("The list isn't from Yellowscribe.");
	}
	const army = value.armyData;
	const order = toArray(value.order).filter(isString);
	const ids = order.length > 0 ? order : Object.keys(army);
	const about = new Set<string>();
	const units: ReadUnit[] = [];
	for (const id of ids) {
		const unit = army[id];
		if (!isObject(unit) || typeof unit.name !== "string") continue;
		for (const keyword of toArray(unit.factionKeywords).filter(isString)) {
			about.add(keyword);
		}
		units.push(readUnit(unit, unit.name));
	}
	return { about: [...about], units };
}

/**
 * The names in a list of Yellowscribe, which are all that the app reads, without the rules text that comes with them.
 * The list keeps its shape, so that it's read the same way.
 */
export function toYellowscribeNames(value: unknown): Json {
	if (!isObject(value) || !isObject(value.armyData)) {
		throw new Error("The list isn't from Yellowscribe.");
	}
	const armyData: Json = {};
	for (const [id, unit] of Object.entries(value.armyData)) {
		if (!isObject(unit) || typeof unit.name !== "string") continue;
		const models = Object.entries(getModels(unit)).flatMap(([key, model]) =>
			isObject(model)
				? [
						[
							key,
							{
								name: String(model.name ?? ""),
								number: Number(model.number) || 1,
								weapons: toArray(model.weapons)
									.filter(isObject)
									.map((weapon) => ({
										name: String(weapon.name ?? ""),
										number: Number(weapon.number) || 1,
									})),
								abilities: getNames(model.abilities),
							},
						],
					]
				: [],
		);
		armyData[id] = {
			name: unit.name,
			factionKeywords: toArray(unit.factionKeywords).filter(isString),
			abilities: getNames(unit.abilities),
			models: { models: Object.fromEntries(models) },
		};
	}
	return { order: toArray(value.order).filter(isString), armyData };
}

function readUnit(unit: Json, name: string): ReadUnit {
	const models = Object.values(getModels(unit));
	const items: ReadItem[] = [];
	const abilities = new Set(getNames(unit.abilities));
	for (const model of models.filter(isObject)) {
		const count = Number(model.number) || 1;
		// Models with a weapon of their own are told apart by their names, as in "Intercessor w/ Plasma pistol".
		const modelName = String(model.name ?? "").replace(/\s+w\/\s.*$/, "");
		items.push({
			name: modelName,
			count,
			items: readWeapons(model.weapons, count),
		});
		for (const ability of getNames(model.abilities)) abilities.add(ability);
	}
	return {
		name,
		...(models.length > 0 && {
			size: items.reduce((sum, item) => sum + item.count, 0),
		}),
		items,
		...(abilities.size > 0 && { abilities: [...abilities] }),
	};
}

/** The models of a unit, by keys that tell them apart. */
function getModels(unit: Json): Json {
	return isObject(unit.models) && isObject(unit.models.models)
		? unit.models.models
		: {};
}

/**
 * The weapons of models, each once, though Yellowscribe names every profile of a weapon, as in "Plasma pistol -
 * standard" and "Plasma pistol - supercharge".
 */
function readWeapons(weapons: unknown, models: number): ReadItem[] {
	const each = new Map<string, { name: string; count: number }>();
	for (const weapon of toArray(weapons).filter(isObject)) {
		const name = toBaseName(String(weapon.name ?? ""));
		const count = Number(weapon.number) || 1;
		const known = each.get(toKey(name));
		if (!known || known.count < count) each.set(toKey(name), { name, count });
	}
	return [...each.values()].map(({ name, count }) => ({
		name,
		count: count * models,
	}));
}

/** The names of abilities, which Yellowscribe gives with their text for units, and on their own for models. */
function getNames(abilities: unknown): string[] {
	if (Array.isArray(abilities)) return abilities.filter(isString);
	return isObject(abilities) ? Object.keys(abilities) : [];
}

function isString(value: unknown): value is string {
	return typeof value === "string";
}

function isObject(value: unknown): value is Json {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toArray(value: unknown): unknown[] {
	return Array.isArray(value) ? value : [];
}
