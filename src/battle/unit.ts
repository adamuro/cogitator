import type { Amount, Unit } from "@/catalogue/types";
import {
	type Effect,
	isSubstitute,
	type SubstituteEffect,
} from "@/simulation/effects";
import { isSimulated, parseKeyword } from "@/simulation/keywords";
import type { AttackType, WeaponProfile } from "@/simulation/types";
import { describeEffect } from "./describe";
import type {
	BattleAbility,
	BattleModel,
	BattlePart,
	BattleUnit,
	BattleWeapon,
} from "./types";

const CUSTOM_PROFILE: WeaponProfile = {
	attacks: "1",
	skill: 3,
	strength: 4,
	ap: 0,
	damage: "1",
	keywords: [],
};

export function createUnit(unit: Unit, army?: string): BattleUnit {
	return attachUnit(
		{ army, parts: [], models: [], weapons: [], abilities: [] },
		unit,
	);
}

/** Adds a character to the unit that it leads or supports. */
export function attachUnit(unit: BattleUnit, attached: Unit): BattleUnit {
	const { id: partId, name, keywords, points } = attached;
	const models = attached.models.map((model, index) => ({
		...model,
		id: getModelId(partId, index),
		partId,
	}));
	const byModel = (counts: number[]) =>
		Object.fromEntries(
			models.map((model, index) => [model.id, counts[index] ?? 0]),
		);
	const weapons = attached.weapons.map(
		({ used, carried, ...weapon }, index) => ({
			...weapon,
			id: `${partId}-weapon-${index}`,
			partId,
			usedBy: byModel(used),
			...(carried && { carriedBy: byModel(carried) }),
			extra: 0,
			profile: 0,
			effects: [],
		}),
	);
	const abilities = attached.abilities.map((ability, index) => ({
		...ability,
		id: `${partId}-ability-${index}`,
		partId,
		active: !ability.optional,
	}));

	// Most players sacrifice the regular models before the special ones.
	models.sort((a, b) => b.count - a.count);

	return {
		...unit,
		parts: [...unit.parts, { id: partId, name, keywords, points }],
		models: sortModels([...unit.models, ...models]),
		weapons: [...unit.weapons, ...weapons],
		abilities: [...unit.abilities, ...abilities],
	};
}

/** The datasheets refer to models by their place in the unit. */
function getModelId(partId: string, index: number): string {
	return `${partId}-model-${index}`;
}

/**
 * Lets a character join a unit of another datasheet, such as one that it can lead. Everything that the
 * player chose for the character comes along, such as its weapons.
 */
export function joinUnit(character: BattleUnit, datasheet: Unit): BattleUnit {
	const unit = createUnit(datasheet, character.army);
	return {
		...unit,
		parts: [...unit.parts, ...character.parts],
		models: sortModels([...unit.models, ...character.models]),
		weapons: [...unit.weapons, ...character.weapons],
		abilities: [...unit.abilities, ...character.abilities],
	};
}

export function detachUnit(unit: BattleUnit, partId: string): BattleUnit {
	const isLeft = (item: { partId: string }) => item.partId !== partId;
	return {
		...unit,
		parts: unit.parts.filter(({ id }) => id !== partId),
		models: unit.models.filter(isLeft),
		weapons: unit.weapons.filter(isLeft),
		abilities: unit.abilities.filter(isLeft),
	};
}

/** A unit without a datasheet, ready to be filled in. */
export function createCustomUnit(name: string): BattleUnit {
	const unit: BattleUnit = {
		parts: [{ id: "custom", name, keywords: ["INFANTRY"], custom: true }],
		models: [],
		weapons: [],
		abilities: [],
	};
	const models = [createModel(unit)];
	return {
		...unit,
		models,
		weapons: (["ranged", "melee"] as const).map((type) => ({
			...createWeapon(unit, type),
			extra: 0,
			usedBy: Object.fromEntries(models.map(({ id }) => [id, 1])),
		})),
	};
}

export function createModel({ parts, models }: BattleUnit): BattleModel {
	const names = models.map(({ name }) => name);
	const [similar] = models;
	return {
		toughness: 4,
		wounds: 1,
		save: 4,
		...similar,
		id: createId(),
		partId: parts[0]?.id ?? "",
		name: getFreeName("Custom model", names),
		count: 1,
		maxCount: 1,
		character: false,
		custom: true,
	};
}

/** A weapon without a datasheet, for the unit or for one of its characters. */
export function createWeapon(
	unit: BattleUnit,
	type: AttackType,
	partId = unit.parts[0]?.id ?? "",
): BattleWeapon {
	const names = unit.weapons
		.filter((weapon) => weapon.type === type)
		.map(({ name }) => name);
	return {
		id: createId(),
		partId,
		name: getFreeName("Custom weapon", names),
		type,
		profiles: [CUSTOM_PROFILE],
		profile: 0,
		replaces: [],
		usedBy: {},
		extra: 1,
		effects: [],
		custom: true,
	};
}

/** Returns the abilities from the datasheets of a unit that matter for this type of attack. */
export function getDatasheetAbilities(
	{ parts, abilities }: BattleUnit,
	side: BattleAbility["side"],
	type: AttackType,
): BattleAbility[] {
	return abilities.filter(
		(ability) =>
			!ability.custom &&
			ability.side === side &&
			(!ability.leading || ability.partId !== parts[0]?.id) &&
			ability.effects.some(({ when }) => !when?.attack || when.attack === type),
	);
}

/** Returns what the player has added to every attack of a unit, or to every attack against it. */
export function getModifiers(
	{ abilities }: BattleUnit,
	side: BattleAbility["side"],
): Effect[] {
	return abilities
		.filter((ability) => ability.custom && ability.side === side)
		.flatMap(({ effects }) => effects);
}

/** Adds a modifier, or removes it if it's already there. */
export function toggleModifier(
	unit: BattleUnit,
	side: BattleAbility["side"],
	effect: Effect,
): BattleUnit {
	return setModifiers(
		unit,
		side,
		toggleEffect(getModifiers(unit, side), effect),
	);
}

/** The die that replaces one roll of the unit, or one against it, like a Miracle dice. */
export function getSubstitute(
	unit: BattleUnit,
	side: BattleAbility["side"],
): SubstituteEffect | undefined {
	return getModifiers(unit, side).find(isSubstitute);
}

/** Uses a die for one roll instead of any that the unit used before, or for none. */
export function setSubstitute(
	unit: BattleUnit,
	side: BattleAbility["side"],
	substitute: SubstituteEffect | null,
): BattleUnit {
	const others = getModifiers(unit, side).filter(
		(effect) => !isSubstitute(effect),
	);
	return setModifiers(
		unit,
		side,
		substitute ? [...others, substitute] : others,
	);
}

/** The dice that the army of a unit keeps to use instead of rolling, such as "Miracle dice", if any. */
export function getDice(
	{ parts }: BattleUnit,
	datasheets: ReadonlyMap<string, Unit>,
): string | undefined {
	return parts
		.map(({ id, custom }) => (custom ? undefined : datasheets.get(id)?.dice))
		.find(Boolean);
}

function setModifiers(
	unit: BattleUnit,
	side: BattleAbility["side"],
	modifiers: Effect[],
): BattleUnit {
	return {
		...unit,
		abilities: [
			...unit.abilities.filter(
				(ability) => !ability.custom || ability.side !== side,
			),
			{
				id: `${side}-modifiers`,
				partId: unit.parts[0]?.id ?? "",
				name: "",
				side,
				effects: modifiers,
				active: true,
				custom: true,
			},
		],
	};
}

/** Returns what the player can change about the chosen profile of a weapon. */
export function getWeaponModifiers(weapon: BattleWeapon): Effect[] {
	const keywords = weapon.profiles[weapon.profile]?.keywords ?? [];
	return [
		// Abilities such as Assault don't change the result, so they're left out.
		...keywords
			.filter((keyword) => isSimulated(parseKeyword(keyword)))
			.map((value): Effect => ({ type: "keyword", value })),
		...weapon.effects,
	];
}

/** Changes the abilities of the chosen profile, or the other modifiers of a weapon. */
export function toggleWeaponModifier(
	weapon: BattleWeapon,
	effect: Effect,
): BattleWeapon {
	const { profiles, profile, effects } = weapon;
	if (effect.type !== "keyword") {
		return { ...weapon, effects: toggleEffect(effects, effect) };
	}

	const toggle = (keywords: string[]) =>
		keywords.includes(effect.value)
			? keywords.filter((keyword) => keyword !== effect.value)
			: [...keywords, effect.value];
	return {
		...weapon,
		profiles: profiles.map((other, index) =>
			index === profile
				? { ...other, keywords: toggle(other.keywords) }
				: other,
		),
	};
}

export function hasEffect(effects: Effect[], effect: Effect): boolean {
	const label = describeEffect(effect);
	return effects.some((other) => describeEffect(other) === label);
}

function toggleEffect(effects: Effect[], effect: Effect): Effect[] {
	const label = describeEffect(effect);
	return hasEffect(effects, effect)
		? effects.filter((other) => describeEffect(other) !== label)
		: [...effects, effect];
}

/**
 * Changes the number of models, but never to more than the datasheet allows. Custom ones are removed
 * when none are left.
 */
export function setModelCount(
	unit: BattleUnit,
	model: BattleModel,
	wanted: number,
): BattleUnit {
	const count = Math.max(0, Math.min(wanted, getMaxModelCount(model)));
	return {
		...unit,
		models:
			model.custom && count === 0
				? unit.models.filter(({ id }) => id !== model.id)
				: replaceItem(unit.models, { ...model, count }),
	};
}

/** Custom models have no limit. */
export function getMaxModelCount(model: BattleModel): number {
	return model.custom ? Number.POSITIVE_INFINITY : model.maxCount;
}

/** Brings every model within its limit, which can be lower than when the unit was saved. */
export function fitModels(unit: BattleUnit): BattleUnit {
	const isOver = unit.models.some(
		(model) => model.count > getMaxModelCount(model),
	);
	if (!isOver) return unit;

	return {
		...unit,
		models: unit.models.map((model) => ({
			...model,
			count: Math.min(model.count, getMaxModelCount(model)),
		})),
	};
}

/** Characters are always the last to be attacked, so they come last. */
export function sortModels(models: BattleModel[]): BattleModel[] {
	return [
		...models.filter(({ character }) => !character),
		...models.filter(({ character }) => character),
	];
}

/** Names the datasheets of a unit, such as "Squad + Leader" for a squad that a character leads. */
export function getUnitName(unit: BattleUnit): string {
	return unit.parts.map(({ name }) => name).join(" + ");
}

/** Returns the name of a weapon. It says whose weapon it is if someone else uses the same one. */
export function getWeaponName(unit: BattleUnit, weapon: BattleWeapon): string {
	const isShared =
		!weapon.custom &&
		unit.weapons.some(
			(other) =>
				other.name === weapon.name &&
				other.type === weapon.type &&
				other.partId !== weapon.partId &&
				getWeaponCount(unit, other) > 0,
		);
	const owner = unit.parts.find(({ id }) => id === weapon.partId);
	return isShared ? `${weapon.name} (${owner?.name})` : weapon.name;
}

export function getWeaponCount(unit: BattleUnit, weapon: BattleWeapon): number {
	if (weapon.custom) return getChosenCount(unit, weapon);
	return (
		getGroupCounts(unit, getInterchangeable(unit, weapon)).get(weapon.id) ?? 0
	);
}

/**
 * Returns the most of a weapon that the models can have: in their free hands, and instead of the
 * weapons that it replaces. Custom weapons have no limit.
 */
export function getMaxWeaponCount(
	unit: BattleUnit,
	weapon: BattleWeapon,
): number {
	if (weapon.custom) return Number.POSITIVE_INFINITY;

	const group = getInterchangeable(unit, weapon);
	const counts = getGroupCounts(unit, group);
	const sum = (weapons: BattleWeapon[]) =>
		weapons.reduce((total, { id }) => total + (counts.get(id) ?? 0), 0);
	const replaced = group.filter(({ name }) => weapon.replaces.includes(name));
	return Math.min(
		getWeaponCap(unit, weapon),
		getSlots(unit, group) - sum(group) + sum([weapon, ...replaced]),
	);
}

/**
 * Returns the most of a weapon that the wargear options allow, whatever the other weapons are: the ones
 * the models carry, and the ones that they can take. Never fewer than they use by default.
 */
function getWeaponCap(unit: BattleUnit, weapon: BattleWeapon): number {
	const { limit, partId } = weapon;
	if (!limit) return Number.POSITIVE_INFINITY;

	const offered = sumAmounts(unit, partId, limit.offered);
	const allowed = limit.max
		? Math.min(offered, sumAmounts(unit, partId, limit.max))
		: offered;
	const cap = getCarriedCount(unit, weapon) + allowed;
	return Math.max(
		getDefaultCount(unit, weapon),
		limit.unique ? Math.min(cap, getPartSize(unit, partId)) : cap,
	);
}

/** Works out numbers such as "1 for every 5 models in the unit", for a part of the unit. */
function sumAmounts(unit: BattleUnit, partId: string, amounts: Amount[]) {
	return amounts.reduce((sum, { count, per, model }) => {
		if (model !== undefined) {
			const id = getModelId(partId, model);
			return (
				sum + count * (unit.models.find((other) => other.id === id)?.count ?? 0)
			);
		}
		return (
			sum + count * (per ? Math.floor(getPartSize(unit, partId) / per) : 1)
		);
	}, 0);
}

function getPartSize(unit: BattleUnit, partId: string): number {
	return unit.models.reduce(
		(sum, model) => (model.partId === partId ? sum + model.count : sum),
		0,
	);
}

/** How many of a weapon the player has chosen, which can be more than the models can hold. */
function getChosenCount(unit: BattleUnit, weapon: BattleWeapon): number {
	return Math.max(0, getDefaultCount(unit, weapon) + weapon.extra);
}

/**
 * Returns how many of each weapon of a group are used. If the models can't hold all that were chosen,
 * for example after some of them were removed, the weapons that were added are left out first.
 */
function getGroupCounts(
	unit: BattleUnit,
	group: BattleWeapon[],
): Map<string, number> {
	const counts = new Map(
		group.map((weapon) => [
			weapon.id,
			Math.min(getChosenCount(unit, weapon), getWeaponCap(unit, weapon)),
		]),
	);
	let excess =
		[...counts.values()].reduce((sum, count) => sum + count, 0) -
		getSlots(unit, group);
	for (const weapon of [...group].reverse()) {
		if (excess <= 0) break;
		const count = counts.get(weapon.id) ?? 0;
		const added = Math.max(0, count - getDefaultCount(unit, weapon));
		const removed = Math.min(excess, added);
		counts.set(weapon.id, count - removed);
		excess -= removed;
	}
	return counts;
}

/**
 * Returns how many weapons of a group the models can use together: as many as they use by default, or
 * as many as they carry if they don't use any of them by default, like pistols. Options such as "This
 * model can be equipped with up to three of the following" add more.
 */
function getSlots(unit: BattleUnit, group: BattleWeapon[]): number {
	const partId = group[0]?.partId ?? "";
	const additions = new Map(
		group.flatMap(({ added = [] }) =>
			added.map(({ option, amount }) => [option, amount]),
		),
	);
	const extra = sumAmounts(unit, partId, [...additions.values()]);
	const sum = (count: (weapon: BattleWeapon) => number) =>
		group.reduce((total, weapon) => total + count(weapon), 0);

	const used = sum((weapon) => getDefaultCount(unit, weapon));
	if (used > 0) return used + extra;
	const carried = sum((weapon) => getCarriedCount(unit, weapon));
	if (carried > 0 || additions.size > 0) return carried + extra;
	// Without any of that, no option for these weapons was understood.
	return getPartSize(unit, partId);
}

function getDefaultCount(unit: BattleUnit, { usedBy }: BattleWeapon): number {
	return countByModel(unit, usedBy);
}

function getCarriedCount(unit: BattleUnit, weapon: BattleWeapon): number {
	return countByModel(unit, weapon.carriedBy ?? weapon.usedBy);
}

function countByModel(unit: BattleUnit, counts: Record<string, number>) {
	const count = unit.models.reduce(
		(sum, model) => sum + model.count * (counts[model.id] ?? 0),
		0,
	);
	return Math.round(count);
}

/**
 * Changes how many of a weapon are used, but never to more than the models can have. A model that takes
 * a new weapon gives up its old one, unless it has a free hand for it. Custom weapons are removed when
 * none are left.
 */
export function setWeaponCount(
	unit: BattleUnit,
	weapon: BattleWeapon,
	wanted: number,
): BattleUnit {
	const count = Math.max(0, Math.min(wanted, getMaxWeaponCount(unit, weapon)));
	if (weapon.custom && count === 0) {
		return {
			...unit,
			weapons: unit.weapons.filter(({ id }) => id !== weapon.id),
		};
	}

	const swaps = getSwaps(unit, weapon, count - getWeaponCount(unit, weapon));
	const swapped = [...swaps.values()].reduce((sum, given) => sum + given, 0);

	return {
		...unit,
		weapons: unit.weapons.map((other) => {
			if (other.id === weapon.id) {
				return { ...other, extra: count - getDefaultCount(unit, other) };
			}
			if (other.partId !== weapon.partId) return other;

			// Weapons such as spears can shoot as well as fight, so both are swapped.
			const given = swaps.get(other.name);
			if (given) return { ...other, extra: other.extra - given };
			if (other.name === weapon.name) {
				return { ...other, extra: other.extra + swapped };
			}
			return other;
		}),
	};
}

/**
 * Returns how many of each weapon the models give up when they take more of a weapon, or how many they
 * take back (as a negative number) when they give some of it up.
 */
function getSwaps(
	unit: BattleUnit,
	weapon: BattleWeapon,
	change: number,
): Map<string, number> {
	const swaps = new Map<string, number>();
	const replaced = unit.weapons.filter(
		(other) =>
			other.partId === weapon.partId &&
			other.type === weapon.type &&
			weapon.replaces.includes(other.name),
	);
	// The models have a free hand if they've given up some of these weapons without taking others.
	const group = getInterchangeable(unit, weapon);
	const free = group.reduce(
		(sum, other) => sum - getWeaponCount(unit, other),
		getSlots(unit, group),
	);

	if (change > 0) {
		let needed = change - Math.max(0, free);
		for (const other of replaced) {
			const given = Math.min(needed, getWeaponCount(unit, other));
			if (given <= 0) continue;
			swaps.set(other.name, given);
			needed -= given;
		}
	} else if (change < 0 && free <= 0) {
		// Models only take back the weapons that they gave up for this one.
		let returned = Math.min(-change, weapon.extra);
		for (const other of replaced) {
			const taken = Math.min(returned, -other.extra);
			if (taken <= 0) continue;
			swaps.set(other.name, -taken);
			returned -= taken;
		}
	}
	return swaps;
}

/**
 * Returns the weapons that can take each other's place, such as a rifle and the special weapons that
 * replace it. Together, the models can hold as many of them as they do at first.
 */
function getInterchangeable(
	unit: BattleUnit,
	weapon: BattleWeapon,
): BattleWeapon[] {
	const candidates = unit.weapons.filter(
		(other) => other.partId === weapon.partId && other.type === weapon.type,
	);
	const group = [weapon];
	for (let index = 0; index < group.length; index++) {
		const current = group[index];
		if (!current) break;
		for (const other of candidates) {
			const isLinked =
				current.replaces.includes(other.name) ||
				other.replaces.includes(current.name) ||
				// Options such as "up to three of the following" add weapons that share extra hands.
				(current.added ?? []).some(({ option }) =>
					other.added?.some((addition) => addition.option === option),
				);
			if (isLinked && !group.includes(other)) group.push(other);
		}
	}
	// In the order of the list, so that it's the same whichever weapon it starts from.
	return candidates.filter((other) => group.includes(other));
}

/**
 * Returns the weapons or abilities of each part of a unit, in the order of the parts. Anything whose part
 * is gone belongs to the first one.
 */
export function groupByPart<T extends { partId: string }>(
	parts: BattlePart[],
	items: T[],
): { part: BattlePart; items: T[] }[] {
	return parts.map((part, index) => ({
		part,
		items: items.filter((item) => getPartIndex(parts, item) === index),
	}));
}

/** Puts weapons in the order in which they attack: those of the unit first, then each character's. */
export function sortByPart<T extends { partId: string }>(
	parts: BattlePart[],
	items: T[],
): T[] {
	return [...items].sort(
		(a, b) => getPartIndex(parts, a) - getPartIndex(parts, b),
	);
}

function getPartIndex(parts: BattlePart[], { partId }: { partId: string }) {
	return Math.max(
		0,
		parts.findIndex(({ id }) => id === partId),
	);
}

/** Puts some of the items in a new order, in the places that they had among all of them. */
export function reorderItems<T>(items: T[], sorted: T[]): T[] {
	const next = sorted.values();
	return items.map((item) =>
		sorted.includes(item) ? (next.next().value ?? item) : item,
	);
}

export function replaceItem<T extends { id: string }>(
	items: T[],
	item: T,
): T[] {
	return items.map((other) => (other.id === item.id ? item : other));
}

/** Returns "Custom weapon", or "Custom weapon 2" if that's taken, and so on. */
function getFreeName(name: string, taken: string[]): string {
	let number = 1;
	while (taken.includes(number === 1 ? name : `${name} ${number}`)) number++;
	return number === 1 ? name : `${name} ${number}`;
}

function createId(): string {
	return Math.random().toString(36).slice(2);
}
