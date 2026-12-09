import type { Stratagem, Unit } from "@/catalogue/types";
import { getUnitStratagems, refreshStratagem } from "./stratagems";
import type { Battle, BattleStratagem, BattleUnit, Side } from "./types";
import { createUnit, fitModels } from "./unit";

/** A model, weapon or ability, which comes from a datasheet unless the player added it. */
interface Item {
	id: string;
	partId: string;
	custom?: boolean;
}

/**
 * Saved fights have their own copies of the datasheets and stratagems, which get the latest rules once the
 * catalogue has loaded. Their models are then brought within the limits, which can be lower than before,
 * and a stratagem that its unit can no longer use is left out.
 */
export function fitBattle(
	battle: Battle,
	datasheets: ReadonlyMap<string, Unit>,
	stratagems: ReadonlyMap<string, Stratagem>,
): Battle {
	const fitUnit = (unit: BattleUnit | null) =>
		unit && fitModels(refreshUnit(unit, datasheets));
	const attacker = fitUnit(battle.attacker);
	const defender = fitUnit(battle.defender);

	const saved: Partial<Record<Side, unknown>> | undefined = battle.stratagems;
	const fitStratagem = (side: Side, unit: BattleUnit | null) => {
		const value = saved?.[side];
		// Fights that were saved before each side could use one stratagem don't use any.
		const used = isStratagem(value) ? value : null;
		// Until the catalogue has loaded, it isn't known which ones the unit can use.
		if (stratagems.size === 0) return used;

		const usable = unit ? getUnitStratagems(unit, datasheets, stratagems) : [];
		return refreshStratagem(used, usable);
	};
	const used = {
		attacker: fitStratagem("attacker", attacker),
		defender: fitStratagem("defender", defender),
	};

	return attacker === battle.attacker &&
		defender === battle.defender &&
		used.attacker === saved?.attacker &&
		used.defender === saved?.defender
		? battle
		: { ...battle, attacker, defender, stratagems: used };
}

/** Whether a saved value is a stratagem, rather than nothing or a list of them. */
function isStratagem(value: unknown): value is BattleStratagem {
	return typeof value === "object" && value !== null && "versions" in value;
}

/**
 * Brings a saved unit up to date with its datasheets, whose rules can change after it was saved: their
 * points and keywords, how many models and weapons they allow, and their abilities. Whatever the player
 * can change stays as it is. If a datasheet has other models or weapons now, the unit keeps the old ones,
 * because the choices of the player are about them.
 */
export function refreshUnit(
	unit: BattleUnit,
	datasheets: ReadonlyMap<string, Unit>,
): BattleUnit {
	return unit.parts.reduce((refreshed, part) => {
		const datasheet = part.custom ? undefined : datasheets.get(part.id);
		return datasheet ? refreshPart(refreshed, datasheet) : refreshed;
	}, unit);
}

function refreshPart(unit: BattleUnit, datasheet: Unit): BattleUnit {
	const { id, name, keywords, points } = datasheet;
	const fresh = createUnit(datasheet);
	const hasSameModels = hasSameItems(
		id,
		unit.models,
		fresh.models,
		(model, other) => model.name === other.name,
	);
	// The weapons refer to the models, so they're only up to date if the models are the same too.
	const hasSameWeapons =
		hasSameModels &&
		hasSameItems(
			id,
			unit.weapons,
			fresh.weapons,
			(weapon, other) =>
				weapon.name === other.name && weapon.type === other.type,
		);

	const parts = keepIfSame(
		unit.parts.map((part) =>
			part.id === id ? update(part, { name, keywords, points }) : part,
		),
		unit.parts,
	);
	const models = hasSameModels
		? takeRules(id, unit.models, fresh.models, ({ maxCount }) => ({
				maxCount,
			}))
		: unit.models;
	const weapons = hasSameWeapons
		? takeRules(
				id,
				unit.weapons,
				fresh.weapons,
				({ usedBy, carriedBy, replaces, limit, added }) => ({
					usedBy,
					carriedBy,
					replaces,
					limit,
					added,
				}),
			)
		: unit.weapons;
	// The player can only switch abilities on and off.
	const abilities = takeRules(
		id,
		unit.abilities,
		fresh.abilities,
		(other, ability) =>
			other.name === ability.name ? { ...other, active: ability.active } : {},
	);

	const isSame =
		parts === unit.parts &&
		models === unit.models &&
		weapons === unit.weapons &&
		abilities === unit.abilities;
	return isSame ? unit : { ...unit, parts, models, weapons, abilities };
}

/** Whether a datasheet has the same items as the copy that the unit has of it. */
function hasSameItems<T extends Item>(
	partId: string,
	items: T[],
	fresh: T[],
	isSame: (item: T, other: T) => boolean,
): boolean {
	const own = items.filter((item) => isFrom(partId, item));
	const byId = new Map(fresh.map((item) => [item.id, item]));
	return (
		own.length === fresh.length &&
		own.every((item) => {
			const other = byId.get(item.id);
			return other !== undefined && isSame(item, other);
		})
	);
}

/** Gives the items of a datasheet the rules of their fresh copies, which have the same ids. */
function takeRules<T extends Item>(
	partId: string,
	items: T[],
	fresh: T[],
	getRules: (other: T, item: T) => Partial<T>,
): T[] {
	const byId = new Map(fresh.map((item) => [item.id, item]));
	return keepIfSame(
		items.map((item) => {
			const other = isFrom(partId, item) ? byId.get(item.id) : undefined;
			return other ? update(item, getRules(other, item)) : item;
		}),
		items,
	);
}

function isFrom(partId: string, item: Item): boolean {
	return item.partId === partId && !item.custom;
}

/** Copies the rules onto an item, unless it has them already. */
function update<T extends object>(item: T, rules: Partial<T>): T {
	const isSame = Object.entries(rules).every(
		([key, value]) =>
			JSON.stringify(item[key as keyof T]) === JSON.stringify(value),
	);
	return isSame ? item : { ...item, ...rules };
}

/** Keeps the old list if none of its items changed, so that the fight isn't simulated again. */
function keepIfSame<T>(items: T[], old: T[]): T[] {
	return items.every((item, index) => item === old[index]) ? old : items;
}
