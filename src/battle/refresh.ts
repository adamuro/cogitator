import type { Detachment, Stratagem, Unit } from "@/catalogue/types";
import { MAX_ATTACKERS } from "./attackers";
import { NO_DETACHMENTS, refreshDetachments } from "./detachments";
import { refreshEnhancement } from "./enhancements";
import { fitSituation } from "./situation";
import {
	getDetachments,
	getUnitStratagems,
	refreshStratagem,
} from "./stratagems";
import type {
	Battle,
	BattleAbility,
	BattleDetachment,
	BattleStratagem,
	BattleUnit,
	BattleWargear,
	BattleWeapon,
	Side,
} from "./types";
import { createUnit, fitModels, withWargear } from "./unit";

/** A model, weapon or ability, which comes from a datasheet unless the player added it. */
interface Item {
	id: string;
	partId: string;
	custom?: boolean;
}

/**
 * Saved fights have their own copies of the datasheets, stratagems and detachments, which get the latest rules
 * once the catalogue has loaded. Their models are then brought within the limits, which can be lower than
 * before, and a stratagem, detachment or enhancement that its unit can no longer use is left out. Facts about the fight
 * that they don't know of yet aren't true. Each attacker after the first one is treated the same.
 */
export function fitBattle(
	battle: Battle,
	datasheets: ReadonlyMap<string, Unit>,
	stratagems: ReadonlyMap<string, Stratagem>,
	detachments: ReadonlyMap<string, Detachment> = new Map(),
): Battle {
	const fitUnit = (unit: BattleUnit | null) =>
		unit && fitModels(refreshUnit(unit, datasheets));
	let attacker = fitUnit(battle.attacker);
	let defender = fitUnit(battle.defender);

	const saved: Partial<Record<Side, unknown>> | undefined = battle.stratagems;
	const fitStratagem = (side: Side, unit: BattleUnit | null) => {
		const value = saved?.[side];
		// Fights that were saved before each side could use one stratagem don't use any.
		const used = isStratagem(value) ? value : null;
		// Until the catalogue has loaded, it isn't known which ones the unit can use.
		if (stratagems.size === 0) return used;

		const usable = unit ? getUnitStratagems(unit, datasheets, stratagems) : [];
		return refreshStratagem(used, usable, unit);
	};
	const used = {
		attacker: fitStratagem("attacker", attacker),
		defender: fitStratagem("defender", defender),
	};

	// Fights that were saved before armies had detachments have none.
	const organised: Partial<Record<Side, unknown>> | undefined =
		battle.detachments;
	const fitDetachments = (side: Side, unit: BattleUnit | null) => {
		const value = organised?.[side];
		const chosen = Array.isArray(value)
			? value.every(isDetachment)
				? value
				: value.filter(isDetachment)
			: NO_DETACHMENTS[side];
		if (detachments.size === 0 || datasheets.size === 0) return chosen;

		const usable = unit
			? getDetachments(unit, datasheets, [...detachments.values()])
			: [];
		return refreshDetachments(chosen, usable);
	};
	const fitted = {
		attacker: fitDetachments("attacker", attacker),
		defender: fitDetachments("defender", defender),
	};
	// Until the catalogue has loaded, it isn't known which enhancements the detachments have.
	if (detachments.size > 0 && datasheets.size > 0) {
		attacker &&= refreshEnhancement(attacker, fitted.attacker);
		defender &&= refreshEnhancement(defender, fitted.defender);
	}

	const situation = fitSituation(battle.situation, attacker, defender);
	const { others: savedOthers, ...rest } = battle;
	const others = attacker
		? fitOthers(savedOthers, (other) =>
				fitBattle(other, datasheets, stratagems, detachments),
			)
		: undefined;

	return attacker === battle.attacker &&
		defender === battle.defender &&
		others === savedOthers &&
		situation === battle.situation &&
		used.attacker === saved?.attacker &&
		used.defender === saved?.defender &&
		fitted.attacker === organised?.attacker &&
		fitted.defender === organised?.defender
		? battle
		: {
				...rest,
				attacker,
				defender,
				situation,
				stratagems: used,
				detachments: fitted,
				...(others && { others }),
			};
}

/** Brings the attackers after the first one up to date, as many as there can be. It's nothing if there are none. */
function fitOthers(
	saved: Battle[] | undefined,
	fit: (other: Battle) => Battle,
): Battle[] | undefined {
	if (!Array.isArray(saved)) return undefined;
	const others = saved
		.filter((other) => other?.attacker)
		.slice(0, MAX_ATTACKERS - 1)
		.map(fit);
	return others.length > 0 ? keepIfSame(others, saved) : undefined;
}

/** Whether a saved value is a stratagem, rather than nothing or a list of them. */
function isStratagem(value: unknown): value is BattleStratagem {
	return typeof value === "object" && value !== null && "versions" in value;
}

function isDetachment(value: unknown): value is BattleDetachment {
	return (
		typeof value === "object" &&
		value !== null &&
		"id" in value &&
		"abilities" in value &&
		Array.isArray(value.abilities)
	);
}

/**
 * Brings a saved unit up to date with its datasheets, whose rules can change after it was saved: their
 * points and keywords, how many models and weapons they allow, and their abilities and wargear. Whatever
 * the player can change stays as it is. If a datasheet has other models or weapons now, the unit keeps the
 * old ones, because the choices of the player are about them.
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
	const { id, name, keywords, points, armies, armyRules } = datasheet;
	const fresh = createUnit(datasheet, unit.army);
	const hasSameModels = hasSameItems(
		id,
		unit.models,
		fresh.models,
		(model, other) => model.name === other.name,
	);
	// The weapons refer to the models, so they're only up to date if the models are the same too. Those of
	// wargear only depend on the wargear, and units that were saved before it had any don't have them.
	const hasSameWeapons =
		hasSameModels &&
		hasSameItems(
			id,
			unit.weapons.filter((weapon) => !isFromWargear(weapon)),
			fresh.weapons.filter((weapon) => !isFromWargear(weapon)),
			(weapon, other) =>
				weapon.name === other.name && weapon.type === other.type,
		);

	const parts = keepIfSame(
		unit.parts.map((part) =>
			part.id === id
				? update(part, { name, keywords, points, armies, armyRules })
				: part,
		),
		unit.parts,
	);
	const models = hasSameModels
		? takeRules(id, unit.models, fresh.models, ({ maxCount }) => ({
				maxCount,
			}))
		: unit.models;
	const weapons = hasSameWeapons
		? refreshWargearWeapons(
				id,
				takeRules(
					id,
					unit.weapons,
					fresh.weapons,
					({
						usedBy,
						carriedBy,
						replaces,
						limit,
						added,
						comesWith,
						comesInPlace,
					}) => ({
						usedBy,
						carriedBy,
						replaces,
						limit,
						added,
						comesWith,
						comesInPlace,
					}),
				),
				fresh.weapons,
			)
		: unit.weapons;
	const abilities = refreshAbilities(id, unit.abilities, fresh.abilities);

	const own = unit.wargear ?? [];
	const wargear = refreshWargear(id, own, fresh.wargear ?? []);

	const isSame =
		parts === unit.parts &&
		models === unit.models &&
		weapons === unit.weapons &&
		abilities === unit.abilities &&
		wargear === own;
	return isSame
		? unit
		: withWargear({ ...unit, parts, models, weapons, abilities }, wargear);
}

/**
 * Gives a part the abilities that its datasheet has now, where its abilities were. The catalogue reads more of
 * them as it gets better, so some can be new and others gone. The player can only switch them on and off, which
 * an ability keeps if the datasheet still has one of the same name for the same side.
 */
function refreshAbilities(
	partId: string,
	abilities: BattleAbility[],
	fresh: BattleAbility[],
): BattleAbility[] {
	const unmatched = abilities.filter((ability) => isFrom(partId, ability));
	const saved = new Map<BattleAbility, BattleAbility>();
	// A datasheet can have several abilities of the same name, so those in the same place are matched first.
	for (const isSamePlace of [true, false]) {
		for (const ability of fresh) {
			if (saved.has(ability)) continue;
			const index = unmatched.findIndex(
				(other) =>
					other.name === ability.name &&
					other.side === ability.side &&
					(!isSamePlace || other.id === ability.id),
			);
			const [other] = index === -1 ? [] : unmatched.splice(index, 1);
			if (other) saved.set(ability, other);
		}
	}

	const refreshed = fresh.map((ability) => {
		const other = saved.get(ability);
		if (!other) return ability;
		const kept = { ...ability, active: other.active };
		return JSON.stringify(kept) === JSON.stringify(other) ? other : kept;
	});
	const others = abilities.filter((ability) => !isFrom(partId, ability));
	const first = abilities.findIndex((ability) => isFrom(partId, ability));
	const at = first === -1 ? others.length : first;
	return keepIfSame(
		[...others.slice(0, at), ...refreshed, ...others.slice(at)],
		abilities,
	);
}

/**
 * Gives the wargear of a datasheet its latest rules, and keeps how much of it the player chose. The unit
 * gets the wargear that it lacks, such as drones if it was saved before there were any, and loses what
 * the datasheet no longer has.
 */
function refreshWargear(
	partId: string,
	items: BattleWargear[],
	fresh: BattleWargear[],
): BattleWargear[] {
	const refreshed = items.flatMap((item) => {
		if (item.partId !== partId) return [item];
		const other = fresh.find((candidate) => isSameItem(item, candidate));
		if (!other) return [];
		const { abilities, pooled, limit, standard, replaces, comesWith } = other;
		// Saved fights can be older than the pieces that the models have from the start.
		const extra = Number.isFinite(item.extra) ? item.extra : 0;
		return [
			update(item, {
				abilities,
				pooled,
				limit,
				standard,
				replaces,
				comesWith,
				extra,
			}),
		];
	});
	const added = fresh.filter(
		(other) => !items.some((item) => isSameItem(item, other)),
	);
	return keepIfSame([...refreshed, ...added], items);
}

/**
 * Gives a datasheet's part of the unit the weapons of its wargear, such as those of gun drones, if it
 * lacks them, and leaves out those of wargear that the datasheet no longer has.
 */
function refreshWargearWeapons(
	partId: string,
	weapons: BattleWeapon[],
	fresh: BattleWeapon[],
): BattleWeapon[] {
	const armed = fresh.filter(isFromWargear);
	const kept = weapons.filter(
		(weapon) =>
			!isFrom(partId, weapon) ||
			!isFromWargear(weapon) ||
			armed.some((other) => isSameItem(weapon, other)),
	);
	const added = armed.filter(
		(other) => !weapons.some((weapon) => isSameItem(weapon, other)),
	);
	return keepIfSame([...kept, ...added], weapons);
}

function isFromWargear(weapon: BattleWeapon): boolean {
	return weapon.wargear !== undefined;
}

function isSameItem(
	item: { id: string; name: string },
	other: { id: string; name: string },
): boolean {
	return item.id === other.id && item.name === other.name;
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
	return items.length === old.length &&
		items.every((item, index) => item === old[index])
		? old
		: items;
}
