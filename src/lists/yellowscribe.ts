import { toBaseName, toKey } from "./names";
import type { ReadItem, ReadList, ReadUnit } from "./types";

/** A code of Yellowscribe, which keeps a list for ten minutes, as in "1a2b3c4d". */
const CODE = /^[\da-f]{8}$/i;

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
	const order = toArray(value.order).filter(
		(id): id is string => typeof id === "string",
	);
	const ids = order.length > 0 ? order : Object.keys(army);
	const about = new Set<string>();
	const units: ReadUnit[] = [];
	for (const id of ids) {
		const unit = army[id];
		if (!isObject(unit) || typeof unit.name !== "string") continue;
		for (const keyword of toArray(unit.factionKeywords)) {
			if (typeof keyword === "string") about.add(keyword);
		}
		units.push(readUnit(unit, unit.name));
	}
	return { about: [...about], units };
}

function readUnit(unit: Json, name: string): ReadUnit {
	const models =
		isObject(unit.models) && isObject(unit.models.models)
			? Object.values(unit.models.models)
			: [];
	const items: ReadItem[] = [];
	const abilities = new Set(
		isObject(unit.abilities) ? Object.keys(unit.abilities) : [],
	);
	for (const model of models.filter(isObject)) {
		const count = Number(model.number) || 1;
		// Models with a weapon of their own are told apart by their names, as in "Intercessor w/ Plasma pistol".
		const modelName = String(model.name ?? "").replace(/\s+w\/\s.*$/, "");
		items.push({
			name: modelName,
			count,
			items: readWeapons(model.weapons, count),
		});
		for (const ability of toArray(model.abilities)) {
			if (typeof ability === "string") abilities.add(ability);
		}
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

function isObject(value: unknown): value is Json {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function toArray(value: unknown): unknown[] {
	return Array.isArray(value) ? value : [];
}
